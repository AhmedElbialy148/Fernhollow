/**
 * Retry wrapper for Supabase calls made during a CSV import.
 *
 * The import wipes before it ingests and has no transaction around the two, so a single
 * transient network error strands the database half-populated — which is exactly what
 * happened on the 2026-07-28 snapshot: one `TypeError: fetch failed` aborted the run
 * after 131 projects were in but zero allocations were.
 *
 * `@supabase/supabase-js` surfaces network failures in the `error` field rather than
 * throwing, so retrying means inspecting `error.message` rather than catching.
 */

/** Attempts after the first try. Four total attempts, ~1.75s of waiting worst case. */
const MAX_RETRIES = 3;

/** Backoff before each retry, in ms. */
const BACKOFF_MS = [250, 500, 1000];

/**
 * Error text that indicates a transport or availability problem rather than a rejected
 * request. Constraint violations, FK errors and bad payloads must NOT match — retrying
 * those just wastes time and hides the real fault.
 */
const TRANSIENT_PATTERN =
  /fetch failed|network|socket hang up|econnreset|econnrefused|etimedout|enotfound|eai_again|timeout|too many requests|service unavailable|bad gateway|gateway time-?out|\b5\d{2}\b/i;

/** True when `message` looks like a transient transport/availability failure. */
export function isTransientError(message: string | undefined | null): boolean {
  if (!message) return false;
  return TRANSIENT_PATTERN.test(message);
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Run a Supabase query, retrying transient failures with exponential backoff.
 *
 * The generic preserves the caller's exact result shape, so `.single()`, `.maybeSingle()`
 * and count queries keep their types. Non-transient errors return immediately —
 * callers keep their existing `if (error)` handling either way.
 *
 * @param label Identifies the operation in retry warnings, e.g. `"orgs.insert"`.
 * @param run Thunk that issues the query. Called afresh on each attempt.
 * @param onRetry Receives a message per retry; wire it to the import's `warnings` array.
 */
export async function retryQuery<T extends { error: { message: string } | null }>(
  label: string,
  run: () => PromiseLike<T>,
  onRetry?: (message: string) => void,
): Promise<T> {
  let result = await run();
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    if (!result.error || !isTransientError(result.error.message)) return result;
    const waitMs = BACKOFF_MS[attempt] ?? 1000;
    onRetry?.(
      `Transient error on ${label} (attempt ${attempt + 1}/${MAX_RETRIES + 1}): ${result.error.message}. Retrying in ${waitMs}ms.`,
    );
    await delay(waitMs);
    result = await run();
  }
  return result;
}
