import { createSign } from "node:crypto";
import type { Order } from "../drizzle/schema.js";
import { statusDescription, statusLabel } from "./orderConstants.js";

type ServiceAccount = {
  client_email: string;
  private_key: string;
  token_uri: string;
};

export type GoogleSheetsSyncStatus = {
  enabled: boolean;
  message: string | null;
  credentialSource: "json" | "base64" | null;
};

// Use the workbook's existing visible worksheet instead of creating a separate tab that the owner may not be viewing.
const SHEET_TITLE = "Sheet1";
const HEADERS = [
  "Order ID", "Created at", "Customer name", "Phone", "Email", "Address", "Delivery location", "Quantity",
  "Book price", "Delivery charge", "Total", "Payment method", "Payment status", "bKash number", "Transaction ID",
  "Order status", "Status note", "Note", "Last updated",
];
const GOOGLE_TIMEOUT_MS = 15_000;

function base64Url(value: string) {
  return Buffer.from(value).toString("base64url");
}

function isServiceAccount(value: unknown): value is ServiceAccount {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ServiceAccount>;
  return [candidate.client_email, candidate.private_key, candidate.token_uri].every(
    field => typeof field === "string" && field.trim().length > 0
  );
}

function readServiceAccountCredential() {
  const encoded = process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64?.trim();
  const rawJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (!encoded && !rawJson) return { raw: null, source: null };
  if (encoded) {
    try {
      return { raw: Buffer.from(encoded, "base64").toString("utf8"), source: "base64" as const };
    } catch {
      return { raw: null, source: "base64" as const };
    }
  }
  return { raw: rawJson!, source: "json" as const };
}

// The credential JSON is parsed once per distinct value instead of on every status check.
let parsedCredentialCache: { raw: string; parsed: unknown; error: boolean } | null = null;
function parseCredential(raw: string) {
  if (parsedCredentialCache?.raw === raw) return parsedCredentialCache;
  try {
    parsedCredentialCache = { raw, parsed: JSON.parse(raw), error: false };
  } catch {
    parsedCredentialCache = { raw, parsed: null, error: true };
  }
  return parsedCredentialCache;
}

function readConfiguredServiceAccount() {
  const credential = readServiceAccountCredential();
  if (!credential.raw) throw new Error("Google Sheets service-account credentials are missing or invalid.");
  const { parsed, error } = parseCredential(credential.raw);
  if (error) throw new Error("Google Sheets service-account credentials are invalid JSON.");
  if (!isServiceAccount(parsed)) throw new Error("Google Sheets service-account credentials are incomplete.");
  return parsed;
}

export function getGoogleSheetsSyncStatus(): GoogleSheetsSyncStatus {
  if (process.env.CURIO_DISABLE_SHEETS_SYNC === "1") {
    return { enabled: false, message: "Google Sheets sync is disabled by CURIO_DISABLE_SHEETS_SYNC=1.", credentialSource: null };
  }

  const credential = readServiceAccountCredential();
  const spreadsheetId = process.env.GOOGLE_SHEETS_SPREADSHEET_ID;
  if (!credential.raw || !spreadsheetId) {
    return { enabled: false, message: "Add GOOGLE_SHEETS_SPREADSHEET_ID and either GOOGLE_SERVICE_ACCOUNT_JSON or GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 to .env.local, then restart pnpm dev.", credentialSource: credential.source };
  }

  const { parsed, error } = parseCredential(credential.raw);
  if (error) {
    return { enabled: false, message: "Google Sheets service-account credentials are invalid. In .env.local, use one-line JSON or GOOGLE_SERVICE_ACCOUNT_JSON_BASE64.", credentialSource: credential.source };
  }
  if (!isServiceAccount(parsed)) {
    return { enabled: false, message: "Google Sheets service-account credentials are incomplete. Use complete JSON or its base64 form.", credentialSource: credential.source };
  }
  return { enabled: true, message: null, credentialSource: credential.source };
}

function getConfig() {
  const status = getGoogleSheetsSyncStatus();
  if (!status.enabled) throw new Error(status.message ?? "Google Sheets sync is not configured.");
  return {
    serviceAccount: readConfiguredServiceAccount(),
    spreadsheetId: process.env.GOOGLE_SHEETS_SPREADSHEET_ID!,
  };
}

export function isGoogleSheetsSyncEnabled() {
  return getGoogleSheetsSyncStatus().enabled;
}

/** True when a local user started configuring Sheets but the setup is incomplete or invalid. */
export function hasGoogleSheetsConfigurationAttempt() {
  return process.env.CURIO_DISABLE_SHEETS_SYNC !== "1"
    && Boolean(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_SERVICE_ACCOUNT_JSON_BASE64 || process.env.GOOGLE_SHEETS_SPREADSHEET_ID);
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();
const sheetIdCache = new Map<string, number>();
const headersWritten = new Set<string>();

async function requestAccessToken(serviceAccount: ServiceAccount) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(JSON.stringify({
    iss: serviceAccount.client_email,
    scope: "https://www.googleapis.com/auth/spreadsheets",
    aud: serviceAccount.token_uri,
    iat: now,
    exp: now + 3600,
  }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  signer.end();
  const signature = signer.sign(serviceAccount.private_key).toString("base64url");
  const response = await fetch(serviceAccount.token_uri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${header}.${claims}.${signature}`,
    }),
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Google token request failed: ${await response.text()}`);
  return (await response.json()) as { access_token: string; expires_in?: number };
}

/** Google access tokens live for an hour; reuse them instead of signing a new JWT on every sync. */
async function getAccessToken(serviceAccount: ServiceAccount) {
  const cacheKey = serviceAccount.client_email;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return { access_token: cached.token };
  const fresh = await requestAccessToken(serviceAccount);
  const lifetimeMs = (fresh.expires_in ?? 3600) * 1000;
  tokenCache.set(cacheKey, { token: fresh.access_token, expiresAt: Date.now() + lifetimeMs - 5 * 60 * 1000 });
  return fresh;
}

async function googleRequest(url: string, accessToken: string, options: RequestInit = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...options.headers },
    signal: options.signal ?? AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  if (!response.ok) {
    const body = await response.text();
    if (response.status === 401) tokenCache.clear();
    if (response.status === 400 || response.status === 404) sheetIdCache.clear();
    throw new Error(`Google Sheets request failed: ${body}`);
  }
  return response;
}

// Sheet writes are serialized per process: row positions come from a read of column A,
// so two overlapping writes could otherwise append duplicates or delete the wrong row.
let sheetQueue: Promise<unknown> = Promise.resolve();
function withSheetLock<T>(task: () => Promise<T>): Promise<T> {
  const run = sheetQueue.then(task, task);
  sheetQueue = run.catch(() => undefined);
  return run;
}

/** Checks token exchange and spreadsheet read access without changing any Sheet data. */
export async function verifyGoogleSheetsConnection() {
  const { serviceAccount, spreadsheetId } = getConfig();
  const { access_token } = await getAccessToken(serviceAccount);
  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  await googleRequest(`${baseUrl}?fields=spreadsheetId`, access_token);
}

async function ensureOrdersSheet(spreadsheetId: string, accessToken: string) {
  const cached = sheetIdCache.get(spreadsheetId);
  if (cached !== undefined) return cached;

  const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  const getMetadata = () => googleRequest(`${baseUrl}?fields=sheets.properties`, accessToken).then(response => response.json()) as Promise<{ sheets?: Array<{ properties: { sheetId: number; title: string } }> }>;
  const metadata = await getMetadata();
  const existingSheet = metadata.sheets?.find(sheet => sheet.properties.title === SHEET_TITLE);
  if (existingSheet) {
    sheetIdCache.set(spreadsheetId, existingSheet.properties.sheetId);
    return existingSheet.properties.sheetId;
  }

  const created = await googleRequest(`${baseUrl}:batchUpdate`, accessToken, {
    method: "POST",
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title: SHEET_TITLE } } }] }),
  }).then(response => response.json()) as { replies?: Array<{ addSheet?: { properties?: { sheetId?: number } } }> };

  const sheetId = created.replies?.[0]?.addSheet?.properties?.sheetId
    ?? (await getMetadata()).sheets?.find(sheet => sheet.properties.title === SHEET_TITLE)?.properties.sheetId;
  if (sheetId === undefined) {
    throw new Error(`Could not locate the ${SHEET_TITLE} worksheet after creating it.`);
  }
  sheetIdCache.set(spreadsheetId, sheetId);
  return sheetId;
}

async function readOrderIdColumn(baseUrl: string, accessToken: string) {
  const encodedRange = encodeURIComponent(`${SHEET_TITLE}!A:A`);
  const existing = await googleRequest(`${baseUrl}/values/${encodedRange}`, accessToken).then(response => response.json()) as { values?: string[][] };
  return existing.values ?? [];
}

export function buildDeleteSheetRowRequest(sheetId: number, rowIndex: number) {
  return {
    requests: [{
      deleteDimension: {
        range: { sheetId, dimension: "ROWS", startIndex: rowIndex, endIndex: rowIndex + 1 },
      },
    }],
  };
}

/** Removes the Sheet1 rows whose Order IDs match, in one batch request. Returns the IDs that had a row. */
export async function deleteOrdersFromGoogleSheet(orderIds: string[]) {
  if (orderIds.length === 0) return [] as string[];
  const { serviceAccount, spreadsheetId } = getConfig();
  return withSheetLock(async () => {
    const { access_token } = await getAccessToken(serviceAccount);
    const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
    const [sheetId, column] = await Promise.all([
      ensureOrdersSheet(spreadsheetId, access_token),
      readOrderIdColumn(baseUrl, access_token),
    ]);
    const wanted = new Set(orderIds);
    const matches = column
      .map((row, index) => ({ orderId: row[0], index }))
      .filter(entry => entry.index >= 1 && wanted.has(entry.orderId));
    if (matches.length === 0) return [] as string[];

    // Delete bottom-up so earlier deletions do not shift the remaining row indexes.
    const requests = matches
      .sort((left, right) => right.index - left.index)
      .flatMap(entry => buildDeleteSheetRowRequest(sheetId, entry.index).requests);
    await googleRequest(`${baseUrl}:batchUpdate`, access_token, {
      method: "POST",
      body: JSON.stringify({ requests }),
    });
    return Array.from(new Set(matches.map(entry => entry.orderId)));
  });
}

/** Removes only the Sheet1 row whose Order ID matches the supplied persistent order. */
export async function deleteOrderFromGoogleSheet(orderId: string) {
  return (await deleteOrdersFromGoogleSheet([orderId])).length > 0;
}

function toIsoString(value: Date | string) {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function rowFor(order: Order) {
  return [
    order.orderId, toIsoString(order.createdAt), order.fullName, order.phone, order.email, order.address,
    order.deliveryLocation === "dhaka" ? "Inside Dhaka" : "Outside Dhaka", order.quantity, order.bookPrice,
    order.deliveryCharge, order.total, order.paymentMethod.toUpperCase(), order.paymentStatus, order.bkashNumber ?? "",
    order.transactionId ?? "", statusLabel(order.status), statusDescription(order.status), order.note ?? "", toIsoString(order.updatedAt),
  ];
}

/**
 * Mirrors orders to the visible Sheet1 tab: one read of column A, then one batch
 * update for rows that already exist and one append for new rows.
 */
export async function syncOrdersToGoogleSheet(orderList: Order[]) {
  if (orderList.length === 0) return;
  const { serviceAccount, spreadsheetId } = getConfig();
  await withSheetLock(async () => {
    const { access_token } = await getAccessToken(serviceAccount);
    const baseUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;

    const writeHeaders = headersWritten.has(spreadsheetId)
      ? Promise.resolve()
      : googleRequest(`${baseUrl}/values/${encodeURIComponent(`${SHEET_TITLE}!A1:S1`)}?valueInputOption=RAW`, access_token, {
          method: "PUT",
          body: JSON.stringify({ values: [HEADERS] }),
        }).then(() => { headersWritten.add(spreadsheetId); });

    const [column] = await Promise.all([readOrderIdColumn(baseUrl, access_token), writeHeaders]);
    const rowByOrderId = new Map<string, number>();
    column.forEach((row, index) => {
      if (index >= 1 && row[0] && !rowByOrderId.has(row[0])) rowByOrderId.set(row[0], index + 1);
    });

    const updates: Array<{ range: string; values: unknown[][] }> = [];
    const appends: unknown[][] = [];
    for (const order of orderList) {
      const rowNumber = rowByOrderId.get(order.orderId);
      if (rowNumber) updates.push({ range: `${SHEET_TITLE}!A${rowNumber}:S${rowNumber}`, values: [rowFor(order)] });
      else appends.push(rowFor(order));
    }

    await Promise.all([
      updates.length
        ? googleRequest(`${baseUrl}/values:batchUpdate`, access_token, {
            method: "POST",
            body: JSON.stringify({ valueInputOption: "USER_ENTERED", data: updates }),
          })
        : undefined,
      appends.length
        ? googleRequest(`${baseUrl}/values/${encodeURIComponent(`${SHEET_TITLE}!A:S`)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, access_token, {
            method: "POST",
            body: JSON.stringify({ values: appends }),
          })
        : undefined,
    ]);
  });
}

/** Mirrors a single order to the visible Sheet1 tab. */
export async function syncOrderToGoogleSheet(order: Order) {
  await syncOrdersToGoogleSheet([order]);
}
