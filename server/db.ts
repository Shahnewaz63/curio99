import { desc, eq, inArray } from "drizzle-orm";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import { drizzle as drizzleNeonHttp } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { Pool } from "pg";
import { InsertOrder, InsertUser, OrderStatus, SheetSyncState, orders, users } from "../drizzle/schema.js";
import { ENV } from "./_core/env.js";
import { createLocalOrderStore } from "./localOrderStore.js";

// Both drivers expose the same query-builder API; the node-postgres type is used for annotations.
type PostgresDb = ReturnType<typeof drizzleNodePg>;
const DATABASE_TIME_ZONE = "Asia/Dhaka";

let db: PostgresDb | null = null;
let dbConnectionString: string | null = null;
const localOrders = createLocalOrderStore();

export function getNeonDatabaseUrl(env: NodeJS.ProcessEnv = process.env) {
  return env.NEON_DATABASE_URL || env.POSTGRES_DATABASE_URL || null;
}

export function getOrderHistoryRuntimeStatus(env: NodeJS.ProcessEnv = process.env) {
  const configured = Boolean(getNeonDatabaseUrl(env));
  return {
    provider: "neon" as const,
    configured,
    message: configured
      ? null
      : "Neon PostgreSQL is required. Add NEON_DATABASE_URL (or the legacy POSTGRES_DATABASE_URL) to .env.local, then restart pnpm dev.",
  };
}

export function isLocalOrderStoreEnabled(env: NodeJS.ProcessEnv = process.env) {
  // The JSON store remains only for isolated automated tests.
  // Production and VSCode orders always require the configured Neon PostgreSQL database.
  if (env.NODE_ENV === "test" || env.VITEST) return true;
  return false;
}

/**
 * Neon's HTTP driver sends each query as a single HTTPS request, so a cold
 * serverless function skips the TCP + TLS + Postgres auth handshake entirely.
 * Non-Neon hosts (or CURIO_DB_DRIVER=pg) use a pooled TCP connection instead.
 */
function shouldUseNeonHttp(connectionString: string) {
  if (process.env.CURIO_DB_DRIVER === "pg") return false;
  if (process.env.CURIO_DB_DRIVER === "neon-http") return true;
  try {
    return new URL(connectionString).hostname.endsWith(".neon.tech");
  } catch {
    return false;
  }
}

function createDatabase(connectionString: string): PostgresDb {
  if (shouldUseNeonHttp(connectionString)) {
    return drizzleNeonHttp(neon(connectionString)) as unknown as PostgresDb;
  }
  const pool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
  });
  // Queries on a pg client are queued, so this always runs before the first real query.
  pool.on("connect", client => { void client.query(`SET TIME ZONE '${DATABASE_TIME_ZONE}'`).catch(() => undefined); });
  pool.on("error", error => console.error("[Database] Idle client error", error));
  return drizzleNodePg(pool);
}

export async function getDb() {
  if (isLocalOrderStoreEnabled()) return null;
  const connectionString = getNeonDatabaseUrl();
  if (!connectionString) return null;
  if (!db || dbConnectionString !== connectionString) {
    db = createDatabase(connectionString);
    dbConnectionString = connectionString;
  }
  return db;
}

async function requireDb() {
  const database = await getDb();
  if (!database) throw new Error(getOrderHistoryRuntimeStatus().message ?? "Neon PostgreSQL order history is unavailable.");
  return database;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (isLocalOrderStoreEnabled()) return;
  if (!user.openId) throw new Error("User openId is required for upsert");
  const database = await requireDb();
  const values: InsertUser = { openId: user.openId, lastSignedIn: user.lastSignedIn ?? new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: values.lastSignedIn, updatedAt: new Date() };
  (["name", "email", "loginMethod"] as const).forEach(field => {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  });
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
    updateSet.role = "admin";
  }
  await database.insert(users).values(values).onConflictDoUpdate({ target: users.openId, set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  if (isLocalOrderStoreEnabled()) return undefined;
  const database = await getDb();
  if (!database) return undefined;
  return (await database.select().from(users).where(eq(users.openId, openId)).limit(1))[0];
}

export async function createOrder(values: InsertOrder) {
  if (isLocalOrderStoreEnabled()) return localOrders.create(values);
  const created = await (await requireDb()).insert(orders).values(values).returning();
  if (!created[0]) throw new Error("Order could not be created.");
  return created[0];
}

export async function getOrderById(orderId: string) {
  if (isLocalOrderStoreEnabled()) return localOrders.getById(orderId);
  return (await (await requireDb()).select().from(orders).where(eq(orders.orderId, orderId)).limit(1))[0];
}

export async function getOrdersByIds(orderIds: string[]) {
  if (orderIds.length === 0) return [];
  if (isLocalOrderStoreEnabled()) return localOrders.list().filter(order => orderIds.includes(order.orderId));
  return (await requireDb()).select().from(orders).where(inArray(orders.orderId, orderIds));
}

/** Reads only the columns the public tracking page shows. */
export async function getOrderForTracking(orderId: string) {
  if (isLocalOrderStoreEnabled()) return localOrders.getById(orderId);
  const rows = await (await requireDb())
    .select({
      orderId: orders.orderId,
      phone: orders.phone,
      deliveryLocation: orders.deliveryLocation,
      quantity: orders.quantity,
      total: orders.total,
      paymentStatus: orders.paymentStatus,
      status: orders.status,
      createdAt: orders.createdAt,
      updatedAt: orders.updatedAt,
    })
    .from(orders)
    .where(eq(orders.orderId, orderId))
    .limit(1);
  return rows[0];
}

export async function listOrders() {
  if (isLocalOrderStoreEnabled()) return localOrders.list();
  return (await requireDb()).select().from(orders).orderBy(desc(orders.createdAt));
}

export async function updateOrderStatus(orderId: string, status: OrderStatus) {
  if (isLocalOrderStoreEnabled()) return localOrders.updateStatus(orderId, status);
  const [updated] = await (await requireDb())
    .update(orders)
    .set({ status, sheetSyncState: "pending", sheetSyncError: null, updatedAt: new Date() })
    .where(eq(orders.orderId, orderId))
    .returning();
  if (!updated) throw new Error("Order not found.");
  return updated;
}

export async function updateOrdersStatus(orderIds: string[], status: OrderStatus) {
  if (isLocalOrderStoreEnabled()) return orderIds.map(orderId => localOrders.updateStatus(orderId, status));
  return (await requireDb())
    .update(orders)
    .set({ status, sheetSyncState: "pending", sheetSyncError: null, updatedAt: new Date() })
    .where(inArray(orders.orderId, orderIds))
    .returning();
}

export async function deleteOrderById(orderId: string) {
  if (isLocalOrderStoreEnabled()) return localOrders.delete(orderId);
  await (await requireDb()).delete(orders).where(eq(orders.orderId, orderId));
}

export async function deleteOrdersByIds(orderIds: string[]) {
  if (orderIds.length === 0) return;
  if (isLocalOrderStoreEnabled()) {
    orderIds.forEach(orderId => localOrders.delete(orderId));
    return;
  }
  await (await requireDb()).delete(orders).where(inArray(orders.orderId, orderIds));
}

export async function updateSheetSyncState(orderId: string, state: SheetSyncState, error?: string | null) {
  if (isLocalOrderStoreEnabled()) return localOrders.updateSheetState(orderId, state, error);
  // The sheet sync bookkeeping intentionally leaves updatedAt alone: customers see
  // updatedAt as "last status update" on the tracking page.
  const [updated] = await (await requireDb())
    .update(orders)
    .set({ sheetSyncState: state, sheetSyncError: error ?? null, sheetSyncedAt: state === "synced" ? new Date() : null })
    .where(eq(orders.orderId, orderId))
    .returning();
  if (!updated) throw new Error("Order not found.");
  return updated;
}

export async function updateSheetSyncStates(orderIds: string[], state: SheetSyncState, error?: string | null) {
  if (orderIds.length === 0) return;
  if (isLocalOrderStoreEnabled()) {
    orderIds.forEach(orderId => localOrders.updateSheetState(orderId, state, error));
    return;
  }
  await (await requireDb())
    .update(orders)
    .set({ sheetSyncState: state, sheetSyncError: error ?? null, sheetSyncedAt: state === "synced" ? new Date() : null })
    .where(inArray(orders.orderId, orderIds));
}
