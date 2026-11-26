import { waitUntil } from "@vercel/functions";

/**
 * Runs work after the response has been sent without blocking the customer.
 *
 * On Vercel, a serverless function is frozen as soon as it responds, so a bare
 * "fire and forget" promise (Sheets sync, emails, Meta events) can silently never
 * finish. waitUntil keeps the function alive until the task settles; outside
 * Vercel it is a no-op and the task simply runs on the long-lived process.
 */
export function runInBackground(label: string, task: () => Promise<unknown>) {
  const promise = Promise.resolve()
    .then(task)
    .catch(error => console.error(`[Background] ${label} failed:`, error));
  try {
    waitUntil(promise);
  } catch {
    // No request context (local dev / tests): the promise still runs.
  }
  return promise;
}
