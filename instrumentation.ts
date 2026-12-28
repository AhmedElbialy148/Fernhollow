/**
 * @file instrumentation.ts
 * Next.js startup hook. Runs once when the server boots, before any route
 * handler — the place to wire the API guard pipeline's adapters. Guarded to the
 * Node.js runtime since the auth adapter pulls in server-only modules.
 */

/** Called by Next.js at server startup. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("@/shared/api/bootstrap");
  }
}
