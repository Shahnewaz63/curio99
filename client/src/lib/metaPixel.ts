/**
 * Thin, safe wrapper around the Meta Pixel (fbq) loaded in index.html.
 *
 * - Never throws: an ad blocker or a failed fbevents.js load must not break ordering.
 * - CONTENT_ID must match `META_CONTENT_ID` in server/routers.ts so browser and
 *   Conversions API events describe the same product.
 */
export const META_CONTENT_ID = "ai-sohojpath";

type FbqParams = Record<string, unknown>;

function fbq(...args: [string, string, FbqParams?, { eventID?: string }?]) {
  try {
    if (typeof window !== "undefined" && typeof window.fbq === "function") window.fbq(...args);
  } catch (error) {
    console.warn("[Meta Pixel] Event failed:", error);
  }
}

export function trackMetaEvent(eventName: string, params?: FbqParams, eventId?: string) {
  if (eventId) fbq("track", eventName, params ?? {}, { eventID: eventId });
  else if (params) fbq("track", eventName, params);
  else fbq("track", eventName);
}

let initiateCheckoutSent = false;

/** Fires InitiateCheckout at most once per page load, whichever order entry point the visitor uses. */
export function trackInitiateCheckoutOnce(params: FbqParams) {
  if (initiateCheckoutSent) return;
  initiateCheckoutSent = true;
  trackMetaEvent("InitiateCheckout", params);
}
