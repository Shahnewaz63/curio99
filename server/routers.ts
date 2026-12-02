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

// ---------------------------------------------------------------------------
// Meta Conversions API (CAPI)
// ---------------------------------------------------------------------------
// Must match META_CONTENT_ID in client/src/lib/metaPixel.ts.
const META_CONTENT_ID = "ai-sohojpath";
const META_GRAPH_API_VERSION = process.env.META_GRAPH_API_VERSION || "v24.0";

/** SHA-256 of a normalized (trimmed, lower-cased) value, as Meta requires for user_data. */
function hashSHA256(value: string): string {
  return crypto.createHash("sha256").update(value.trim().toLowerCase()).digest("hex");
}

/** Meta wants phones as digits with country code and no leading zero: 01XXXXXXXXX -> 8801XXXXXXXXX. */
function metaPhone(phone: string) {
  const digits = phone.replace(/[^\d]/g, "");
  if (digits.startsWith("880")) return digits;
  if (digits.startsWith("0")) return `88${digits}`;
  if (digits.startsWith("1")) return `880${digits}`;
  return digits;
}

function headerValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function readCookie(cookieHeader: string | undefined, name: string) {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const index = part.indexOf("=");
    if (index > -1 && part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()) || undefined; } catch { return undefined; }
    }
  }
  return undefined;
}

export type MetaRequestContext = {
  clientIp?: string;
  userAgent?: string;
  fbp?: string;
  fbc?: string;
  eventSourceUrl?: string;
};

/** Browser signals Meta uses to match a server event to a person and to the pixel's browser event. */
export function metaRequestContext(request: { ip?: string; headers: Record<string, string | string[] | undefined> }): MetaRequestContext {
  const cookieHeader = headerValue(request.headers.cookie);
  const forwardedFor = headerValue(request.headers["x-forwarded-for"])?.split(",")[0]?.trim();
  const realIp = headerValue(request.headers["x-real-ip"])?.trim();
  const referer = headerValue(request.headers.referer) || headerValue(request.headers.referrer);
  let fbc = readCookie(cookieHeader, "_fbc");
  // If the pixel cookie is missing (blocked script, first hit), rebuild fbc from the ad click ID.
  if (!fbc && referer) {
    try {
      const fbclid = new URL(referer).searchParams.get("fbclid");
      if (fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
    } catch { /* ignore malformed referer */ }
  }
  return {
    clientIp: forwardedFor || realIp || request.ip || undefined,
    userAgent: headerValue(request.headers["user-agent"]),
    fbp: readCookie(cookieHeader, "_fbp"),
    fbc,
    eventSourceUrl: referer || (headerValue(request.headers.origin) ? `${headerValue(request.headers.origin)}/` : undefined),
  };
}

/** Sends the Purchase event server-side; event_id equals the browser pixel's eventID so Meta deduplicates. */
async function sendMetaCapiPurchaseEvent(order: {
  orderId: string;
  phone: string;
  email: string;
  fullName: string;
  quantity: number;
  bookPrice: number;
  total: number;
}, request: MetaRequestContext) {
  const pixelId = process.env.META_PIXEL_ID?.trim();
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();

  if (!pixelId || !accessToken) {
    console.warn(`[Meta CAPI] Skipped Purchase for ${order.orderId}: META_PIXEL_ID or META_CAPI_ACCESS_TOKEN is not set.`);
    return;
  }

  const nameParts = order.fullName.trim().split(/\s+/).filter(Boolean);
  const hasRealEmail = Boolean(order.email) && order.email !== PLACEHOLDER_CUSTOMER_EMAIL;
  const user_data: Record<string, unknown> = {
    ph: [hashSHA256(metaPhone(order.phone))],
    external_id: [hashSHA256(metaPhone(order.phone))],
    country: [hashSHA256("bd")],
  };
  if (hasRealEmail) user_data.em = [hashSHA256(order.email)];
  if (nameParts.length > 0) user_data.fn = [hashSHA256(nameParts[0])];
  if (nameParts.length > 1) user_data.ln = [hashSHA256(nameParts[nameParts.length - 1])];
  if (request.clientIp) user_data.client_ip_address = request.clientIp;
  if (request.userAgent) user_data.client_user_agent = request.userAgent;
  if (request.fbp) user_data.fbp = request.fbp;
  if (request.fbc) user_data.fbc = request.fbc;

  const payload: Record<string, unknown> = {
    data: [
      {
        event_name: "Purchase",
        event_time: Math.floor(Date.now() / 1000),
        event_id: String(order.orderId), // must equal the browser pixel eventID in Home.tsx
        action_source: "website",
        ...(request.eventSourceUrl ? { event_source_url: request.eventSourceUrl } : {}),
        user_data,
        custom_data: {
          value: order.total,
          currency: "BDT",
          content_name: "AI সহজপাঠ",
          content_type: "product",
          content_ids: [META_CONTENT_ID],
          contents: [{ id: META_CONTENT_ID, quantity: order.quantity, item_price: order.bookPrice }],
          num_items: order.quantity,
          order_id: order.orderId,
        },
      },
    ],
    access_token: accessToken,
  };

  // Attach test code if configured, so events show in Events Manager > Test events.
  if (process.env.META_TEST_EVENT_CODE?.trim()) {
    payload.test_event_code = process.env.META_TEST_EVENT_CODE.trim();
  }

  try {
    const res = await fetch(`https://graph.facebook.com/${META_GRAPH_API_VERSION}/${encodeURIComponent(pixelId)}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error(`[Meta CAPI Error] Failed to send Purchase event for ${order.orderId} (HTTP ${res.status}):`, errorText);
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
    create: publicProcedure.input(orderInput).mutation(async ({ ctx, input }) => {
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
      // Read request headers now: they are not safe to touch after the response is sent.
      const metaRequest = metaRequestContext(ctx.req);
      runInBackground(`Meta CAPI ${order.orderId}`, () => sendMetaCapiPurchaseEvent({
        orderId: order.orderId,
        phone: order.phone,
        email: order.email,
        fullName: order.fullName,
        quantity: order.quantity,
        bookPrice: order.bookPrice,
        total: order.total,
      }, metaRequest));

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
