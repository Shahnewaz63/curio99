import { customAlphabet } from "nanoid";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import crypto from "crypto";
import { COOKIE_NAME } from "../shared/const.js";
import { orderStatuses } from "../drizzle/schema.js";
import type { Order } from "../drizzle/schema.js";
import { createOrder, deleteOrderById, deleteOrdersByIds, getOrderById, getOrderForTracking, getOrdersByIds, listOrders, updateOrderStatus, updateOrdersStatus, updateSheetSyncStates } from "./db.js";
import { getSessionCookieOptions } from "./_core/cookies.js";
import { CREDENTIAL_ADMIN_OPEN_ID, CREDENTIAL_ADMIN_SESSION_MS, isCredentialAdminConfigured, verifyCredentialAdminLogin } from "./adminCredentials.js";
import { sdk } from "./_core/sdk.js";
import { adminProcedure, publicProcedure, router } from "./_core/trpc.js";
import { deleteOrderFromGoogleSheet, deleteOrdersFromGoogleSheet, getGoogleSheetsSyncStatus, hasGoogleSheetsConfigurationAttempt, isGoogleSheetsSyncEnabled, syncOrderToGoogleSheet, syncOrdersToGoogleSheet, verifyGoogleSheetsConnection } from "./googleSheets.js";
import { calculateOrderTotals, statusLabel } from "./orderConstants.js";
import { systemRouter } from "./_core/systemRouter.js";
import { PLACEHOLDER_CUSTOMER_EMAIL, sendOrderPlacedEmail, sendOrderDeliveredEmail } from "./mailer.js";
import { runInBackground } from "./background.js";
import { createSteadfastParcel } from "./steadfast.js";

// Unambiguous characters only (no 0/O, 1/I/L), so customers can read the ID back over the phone.
const newOrderCode = customAlphabet("23456789ABCDEFGHJKMNPQRSTUVWXYZ", 8);

// Helper function to SHA-256 hash sensitive user data for Meta CAPI
function hashSHA256(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

// Background non-blocking Meta Conversions API (CAPI) Purchase Event
async function sendMetaCapiPurchaseEvent(order: {
  orderId: string;
  phone: string;
  email: string;
  fullName: string;
  quantity: number;
  total: number;
}) {
  const pixelId = process.env.META_PIXEL_ID;
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN;

  if (!pixelId || !accessToken) {
    return;
  }

  const payload: Record<string, any> = {
    data: [
      {
        event_name: "Purchase",
        event_time: Math.floor(Date.now() / 1000),
        event_id: String(order.orderId), // EXACT MATCH to client-side eventID in Home.tsx
        action_source: "website",
        user_data: {
          ph: [hashSHA256(order.phone)],
          em: order.email && order.email !== PLACEHOLDER_CUSTOMER_EMAIL ? [hashSHA256(order.email)] : undefined,
          fn: order.fullName ? [hashSHA256(order.fullName.split(" ")[0])] : undefined,
        },
        custom_data: {
          value: order.total,
          currency: "BDT",
          content_name: "AI সহজপাঠ",
          content_type: "product",
          num_items: order.quantity,
        },
      },
    ],
  };

  // Attach test code if configured in environment variables
  if (process.env.META_TEST_EVENT_CODE) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE;
  }

  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${pixelId}/events?access_token=${encodeURIComponent(accessToken)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error(`[Meta CAPI Error] Failed to send Purchase event for ${order.orderId}:`, errorText);
    }
  } catch (err) {
    console.error(`[Meta CAPI Error] Exception sending Purchase event for ${order.orderId}:`, err);
  }
}

// Ultra-permissive input schema to prevent HTTP 400 validation failures during launch
export const orderInput = z.object({
  fullName: z.string().trim().min(1, "Name is required").max(160),
  phone: z
    .string()
    .trim()
    .transform((val) => val.replace(/[^\d]/g, "")) // Strips spaces, dashes, and non-digits
    .pipe(z.string().min(10, "Invalid phone number").max(15)),
  email: z
    .string()
    .trim()
    .optional()
    .or(z.literal(""))
    .transform((val) => {
      if (!val || !val.includes("@")) return PLACEHOLDER_CUSTOMER_EMAIL;
      return val;
    }),
  address: z.string().trim().min(2, "Address is required"),
  location: z.enum(["dhaka", "outside"]),
  quantity: z.coerce.number().int().min(1).max(50).default(1),
  note: z.string().trim().max(1000).optional().or(z.literal("")),
  payment: z.enum(["cod", "bkash"]),
  bkashNumber: z.string().trim().max(32).optional().or(z.literal("")),
  transactionId: z.string().trim().max(128).optional().or(z.literal("")),
}).superRefine((value, context) => {
  if (value.payment === "bkash" && (!value.transactionId || value.transactionId.trim() === "")) {
    context.addIssue({ 
      code: z.ZodIssueCode.custom, 
      path: ["transactionId"], 
      message: "A bKash transaction ID is required." 
    });
  }
});

function normalizeBangladeshPhone(value: string) {
  const digits = value.replace(/[^\d]/g, "");
  if (digits.startsWith("880")) return `0${digits.slice(3)}`;
  if (digits.startsWith("1")) return `0${digits}`;
  return digits;
}

const adminCredentialInput = z
  .object({
    id: z.string().trim().optional(),
    loginId: z.string().trim().optional(),
    username: z.string().trim().optional(),
    password: z.string().min(1).max(512),
  })
  .transform((data) => ({
    id: (data.id || data.loginId || data.username || "").trim(),
    password: data.password,
  }))
  .refine((data) => data.id.length > 0, {
    message: "Administrator login ID or username is required.",
  });

const credentialAttempts = new Map<string, { attempts: number; resetAt: number }>();
const MAX_CREDENTIAL_ATTEMPTS = 5;
const CREDENTIAL_ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

function credentialAttemptKey(request: { ip?: string; headers: Record<string, string | string[] | undefined> }) {
  const forwardedFor = request.headers["x-forwarded-for"];
  const forwardedIp = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor?.split(",")[0];
  return forwardedIp?.trim() || request.ip || "unknown";
}

function recordCredentialFailure(key: string) {
  const now = Date.now();
  const existing = credentialAttempts.get(key);
  const current = !existing || existing.resetAt <= now ? { attempts: 0, resetAt: now + CREDENTIAL_ATTEMPT_WINDOW_MS } : existing;
  current.attempts += 1;
  credentialAttempts.set(key, current);
}

function credentialLoginIsRateLimited(key: string) {
  const record = credentialAttempts.get(key);
  if (!record) return false;
  if (record.resetAt <= Date.now()) {
    credentialAttempts.delete(key);
    return false;
  }
  return record.attempts >= MAX_CREDENTIAL_ATTEMPTS;
}

function sheetErrorMessage(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 1500) : "Unknown Sheets synchronization error.";
}

/** Mirrors orders to Google Sheets with one sheet read/write and one database update for the whole batch. */
async function mirrorOrders(orderList: Order[]) {
  if (orderList.length === 0) return;
  const orderIds = orderList.map(order => order.orderId);
  const sheetsStatus = getGoogleSheetsSyncStatus();
  if (!sheetsStatus.enabled) {
    if (hasGoogleSheetsConfigurationAttempt()) {
      await updateSheetSyncStates(orderIds, "failed", sheetsStatus.message ?? "Google Sheets sync is not configured.");
    }
    return;
  }

  try {
    if (orderList.length === 1) await syncOrderToGoogleSheet(orderList[0]);
    else await syncOrdersToGoogleSheet(orderList);
    await updateSheetSyncStates(orderIds, "synced");
  } catch (error) {
    console.error(`[Sheets] Failed to sync ${orderIds.join(", ")}`, error);
    await updateSheetSyncStates(orderIds, "failed", sheetErrorMessage(error));
  }
}

async function mirrorOrder(order: Order) {
  await mirrorOrders([order]);
}

function deliveredEmailFor(order: Order) {
  return () => sendOrderDeliveredEmail({
    orderId: order.orderId,
    trackingId: order.orderId,
    customerName: order.fullName,
    customerEmail: order.email,
    phone: order.phone,
    shippingAddress: order.address,
  });
}

async function deleteOrdersWithSheet(orderIds: string[]) {
  const existing = await getOrdersByIds(orderIds);
  if (existing.length !== orderIds.length) throw new TRPCError({ code: "NOT_FOUND", message: orderIds.length === 1 ? "Order not found." : "One or more selected orders no longer exist." });

  let sheetRowsRemoved: string[] = [];
  if (isGoogleSheetsSyncEnabled()) {
    try {
      if (orderIds.length === 1) {
        sheetRowsRemoved = (await deleteOrderFromGoogleSheet(orderIds[0])) ? [orderIds[0]] : [];
      } else {
        sheetRowsRemoved = await deleteOrdersFromGoogleSheet(orderIds);
      }
    } catch (error) {
      console.warn(`[Sheets] Could not remove rows for ${orderIds.join(", ")} from sheet:`, error);
    }
  }

  if (orderIds.length === 1) await deleteOrderById(orderIds[0]);
  else await deleteOrdersByIds(orderIds);
  return { orderIds, sheetRowsRemoved };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    adminCredentialConfiguration: publicProcedure.query(async () => ({ configured: await isCredentialAdminConfigured() })),
    adminCredentialLogin: publicProcedure.input(adminCredentialInput).mutation(async ({ ctx, input }) => {
      const attemptKey = credentialAttemptKey(ctx.req);
      if (credentialLoginIsRateLimited(attemptKey) || !(await verifyCredentialAdminLogin(input.id, input.password))) {
        recordCredentialFailure(attemptKey);
        throw new TRPCError({ code: "UNAUTHORIZED", message: "Invalid administrator credentials." });
      }
      credentialAttempts.delete(attemptKey);
      const token = await sdk.createSessionToken(CREDENTIAL_ADMIN_OPEN_ID, { name: "Curio Admin", expiresInMs: CREDENTIAL_ADMIN_SESSION_MS });
      ctx.res.cookie(COOKIE_NAME, token, { ...getSessionCookieOptions(ctx.req), maxAge: CREDENTIAL_ADMIN_SESSION_MS });
      return { success: true, token } as const;
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  orders: router({
    create: publicProcedure.input(orderInput).mutation(async ({ input }) => {
      const { bookPrice, deliveryCharge, total } = calculateOrderTotals(input.location, input.quantity);
      // A broken Sheets setup is known without any network call: record it in the same insert.
      const sheetsStatus = getGoogleSheetsSyncStatus();
      const sheetsMisconfigured = !sheetsStatus.enabled && hasGoogleSheetsConfigurationAttempt();
      const order = await createOrder({
        orderId: `CURIO-${newOrderCode()}`,
        fullName: input.fullName,
        phone: normalizeBangladeshPhone(input.phone),
        email: input.email || PLACEHOLDER_CUSTOMER_EMAIL,
        address: input.address,
        deliveryLocation: input.location,
        quantity: input.quantity,
        note: input.note || null,
        paymentMethod: input.payment,
        bkashNumber: input.payment === "bkash" ? input.bkashNumber || null : null,
        transactionId: input.payment === "bkash" ? input.transactionId || null : null,
        bookPrice,
        deliveryCharge,
        total,
        paymentStatus: input.payment === "cod" ? "Payment on delivery" : "Awaiting verification",
        status: "confirmation_pending",
        ...(sheetsMisconfigured ? { sheetSyncState: "failed" as const, sheetSyncError: sheetsStatus.message ?? "Google Sheets sync is not configured." } : {}),
      });

      // The customer gets the response as soon as the order row exists. Sheets, email and
      // Meta CAPI run afterwards; waitUntil keeps the serverless function alive for them.
      if (sheetsStatus.enabled) runInBackground(`Sheets sync ${order.orderId}`, () => mirrorOrder(order));
      runInBackground(`Order email ${order.orderId}`, () => sendOrderPlacedEmail({
        orderId: order.orderId,
        trackingId: order.orderId,
        customerName: order.fullName,
        customerEmail: order.email,
        phone: order.phone,
        shippingAddress: order.address,
        totalAmount: order.total,
      }));
      runInBackground(`Meta CAPI ${order.orderId}`, () => sendMetaCapiPurchaseEvent({
        orderId: order.orderId,
        phone: order.phone,
        email: order.email,
        fullName: order.fullName,
        quantity: order.quantity,
        total: order.total,
      }));

      return order;
    }),
    track: publicProcedure.input(z.object({ orderId: z.string().trim().min(4).max(32), phone: z.string().trim().min(8).max(32) })).query(async ({ input }) => {
      const orderId = input.orderId.replace(/^#/, "").replace(/\s+/g, "").toUpperCase();
      const order = await getOrderForTracking(orderId);
      if (!order || normalizeBangladeshPhone(order.phone) !== normalizeBangladeshPhone(input.phone)) return null;
      return {
        orderId: order.orderId,
        phone: order.phone,
        deliveryLocation: order.deliveryLocation,
        quantity: order.quantity,
        total: order.total,
        paymentStatus: order.paymentStatus,
        status: order.status,
        statusLabel: statusLabel(order.status),
        createdAt: order.createdAt,
        updatedAt: order.updatedAt,
      };
    }),
    adminList: adminProcedure.query(async () => listOrders()),
    adminSheetSyncStatus: adminProcedure.query(() => getGoogleSheetsSyncStatus()),
    adminCheckSheetConnection: adminProcedure.mutation(async () => {
      await verifyGoogleSheetsConnection();
      return { connected: true } as const;
    }),
    adminUpdateStatus: adminProcedure.input(z.object({ orderId: z.string().trim().min(4).max(32), status: z.enum(orderStatuses) })).mutation(async ({ input }) => {
      const orderId = input.orderId.toUpperCase();
      const previousOrder = await getOrderById(orderId);
      if (!previousOrder) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      const updated = await updateOrderStatus(orderId, input.status);

      runInBackground(`Sheets sync ${updated.orderId}`, () => mirrorOrder(updated));
      if (input.status === "delivered" && previousOrder.status !== "delivered") {
        runInBackground(`Delivered email ${updated.orderId}`, deliveredEmailFor(updated));
      }

      return updated;
    }),
    adminBookParcel: adminProcedure.input(z.object({ orderId: z.string().trim().min(4).max(32) })).mutation(async ({ input }) => {
      const orderId = input.orderId.toUpperCase();
      const order = await getOrderById(orderId);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      if (order.status !== "confirmation_pending") throw new TRPCError({ code: "BAD_REQUEST", message: "Only orders awaiting confirmation can be booked." });

      let consignment;
      try {
        consignment = await createSteadfastParcel(order);
      } catch (error) {
        throw new TRPCError({ code: "BAD_GATEWAY", message: `Steadfast booking failed: ${error instanceof Error ? error.message : String(error)}` });
      }

      const updated = await updateOrderStatus(orderId, "processing");
      runInBackground(`Sheets sync ${updated.orderId}`, () => mirrorOrder(updated));
      return { order: updated, consignmentId: consignment.consignment_id, trackingCode: consignment.tracking_code };
    }),
    adminBulkUpdateStatus: adminProcedure.input(z.object({ orderIds: z.array(z.string().trim().min(4).max(32)).min(1).max(100), status: z.enum(orderStatuses) })).mutation(async ({ input }) => {
      const orderIds = Array.from(new Set(input.orderIds.map(orderId => orderId.toUpperCase())));
      const existing = await getOrdersByIds(orderIds);
      if (existing.length !== orderIds.length) throw new TRPCError({ code: "NOT_FOUND", message: "One or more selected orders no longer exist." });
      const previousStatus = new Map(existing.map(order => [order.orderId, order.status]));

      const updated = await updateOrdersStatus(orderIds, input.status);

      runInBackground(`Sheets sync ${orderIds.length} orders`, () => mirrorOrders(updated));
      if (input.status === "delivered") {
        for (const order of updated) {
          if (previousStatus.get(order.orderId) !== "delivered") {
            runInBackground(`Delivered email ${order.orderId}`, deliveredEmailFor(order));
          }
        }
      }

      const byId = new Map(updated.map(order => [order.orderId, order]));
      return orderIds.map(orderId => byId.get(orderId));
    }),
    adminRetrySheetSync: adminProcedure.input(z.object({ orderId: z.string().trim().min(4).max(32) })).mutation(async ({ input }) => {
      const orderId = input.orderId.toUpperCase();
      const existing = await getOrderById(orderId);
      if (!existing) throw new TRPCError({ code: "NOT_FOUND", message: "Order not found." });
      await mirrorOrder(existing);
      const order = (await getOrderById(orderId))!;
      if (order.sheetSyncState === "failed") throw new TRPCError({ code: "BAD_REQUEST", message: order.sheetSyncError ?? "Google Sheets sync failed." });
      return order;
    }),
    adminDeleteOrder: adminProcedure.input(z.object({ orderId: z.string().trim().min(4).max(32) })).mutation(async ({ input }) => {
      const { orderIds, sheetRowsRemoved } = await deleteOrdersWithSheet([input.orderId.toUpperCase()]);
      return { orderId: orderIds[0], sheetRowRemoved: sheetRowsRemoved.length > 0 };
    }),
    adminBulkDeleteOrders: adminProcedure.input(z.object({ orderIds: z.array(z.string().trim().min(4).max(32)).min(1).max(100) })).mutation(async ({ input }) => {
      const orderIds = Array.from(new Set(input.orderIds.map(orderId => orderId.toUpperCase())));
      const { sheetRowsRemoved } = await deleteOrdersWithSheet(orderIds);
      return { deletedOrderIds: orderIds, sheetRowsRemoved: sheetRowsRemoved.length };
    }),
  }),
});

export type AppRouter = typeof appRouter;
