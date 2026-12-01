import type { Order } from "../drizzle/schema.js";

const STEADFAST_CREATE_ORDER_URL = "https://portal.packzy.com/api/v1/create_order";
const BOOK_WEIGHT_KG = 0.15;

export type SteadfastConsignment = {
  consignment_id: number;
  invoice: string;
  tracking_code: string;
  status: string;
};

export function isSteadfastConfigured() {
  return Boolean(process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY);
}

export function steadfastParcelFor(order: Order) {
  return {
    invoice: order.orderId,
    recipient_name: order.fullName,
    recipient_phone: order.phone,
    recipient_address: order.address,
    // bKash orders are paid in advance, so the courier collects nothing.
    cod_amount: order.paymentMethod === "cod" ? order.total : 0,
    note: order.note ?? undefined,
    item_type: "book",
    item_description: `Book x${order.quantity}`,
    weight: Number((BOOK_WEIGHT_KG * order.quantity).toFixed(2)),
    total_lot: order.quantity,
  };
}

export async function createSteadfastParcel(order: Order): Promise<SteadfastConsignment> {
  const apiKey = process.env.STEADFAST_API_KEY;
  const secretKey = process.env.STEADFAST_SECRET_KEY;
  if (!apiKey || !secretKey) throw new Error("Steadfast is not configured. Set STEADFAST_API_KEY and STEADFAST_SECRET_KEY.");

  const res = await fetch(STEADFAST_CREATE_ORDER_URL, {
    method: "POST",
    headers: { "Api-Key": apiKey, "Secret-Key": secretKey, "Content-Type": "application/json" },
    body: JSON.stringify(steadfastParcelFor(order)),
    signal: AbortSignal.timeout(20_000),
  });

  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data?.consignment) {
    const errors = data?.errors ? Object.values(data.errors).flat().join(" ") : "";
    throw new Error(errors || data?.message || `Steadfast responded with HTTP ${res.status}.`);
  }
  return data.consignment as SteadfastConsignment;
}
