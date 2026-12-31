import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/server";

/** Client IP as reported by the hosting proxy. */
function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || "unknown";
}

export interface RateLimitRule {
  /** Namespaces the counter, e.g. `login`. */
  name: string;
  max: number;
  windowSeconds: number;
  /** Extra dimension such as the target email, so one account cannot be hammered from many IPs. */
  subject?: string;
  /** Refuse the request when the limiter itself fails. For endpoints that cost money. */
  failClosed?: boolean;
}

/**
 * Enforce limits backed by the `check_rate_limit` Postgres function.
 *
 * Counts per IP, and separately per `subject` when given. If the limiter itself fails the
 * request is allowed and the error logged, unless `failClosed` is set: an outage here should
 * not lock everyone out.
 *
 * @returns a 429 response when over the limit, otherwise null
 */
export async function enforceRateLimit(
  req: NextRequest,
  { name, max, windowSeconds, subject, failClosed }: RateLimitRule,
): Promise<NextResponse | null> {
  const keys = [`${name}:ip:${clientIp(req)}`];
  if (subject) keys.push(`${name}:subject:${subject.trim().toLowerCase().slice(0, 254)}`);

  const db = await createAdminClient();
  const results = await Promise.all(
    keys.map((p_key) =>
      db.rpc("check_rate_limit", { p_key, p_max: max, p_window_seconds: windowSeconds }),
    ),
  );

  for (const { error } of results) {
    if (error) console.error("[rate-limit] check failed:", error.message);
  }
  const blocked = results.some((r) => r.data === false || (failClosed && r.error));
  if (!blocked) return null;

  const message = "Too many attempts. Please try again later.";
  return NextResponse.json(
    { error: message, message, success: false },
    { status: 429, headers: { "Retry-After": String(windowSeconds) } },
  );
}
