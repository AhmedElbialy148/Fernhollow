import { NextResponse, type NextRequest } from "next/server";
import { buildLoginResponse } from "@/lib/auth/login-response";
import { DEMO_MODE, DEMO_PERSONAS, isDemoPersona } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient, createClient } from "@/lib/supabase/server";

const MAX_ATTEMPTS = 6;

/**
 * Sign the visitor in and return the user id.
 *
 * Supabase keeps one login token per account, so when visitors click at the same moment each
 * new token cancels the previous one. Retry with a fresh token after a short random wait.
 */
async function signInAs(email: string): Promise<string> {
  const admin = await createAdminClient();
  const supabase = await createClient();

  for (let attempt = 1; ; attempt++) {
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    if (linkError) throw linkError;

    const { data, error } = await supabase.auth.verifyOtp({
      type: "magiclink",
      token_hash: link.properties.hashed_token,
    });
    if (data.user) return data.user.id;
    if (error?.code !== "otp_expired" || attempt === MAX_ATTEMPTS) throw error ?? new Error("No user returned");
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 400 * attempt));
  }
}

/**
 * POST /api/auth/demo-login — body `{ persona: "admin" | "investor" }`.
 *
 * Signs in with a one-time link token minted server-side, so no demo password is published
 * and the buttons keep working even if someone changes a demo account's password.
 */
export async function POST(request: NextRequest) {
  if (!DEMO_MODE) return NextResponse.json({ error: "Not found" }, { status: 404 });

  try {
    const { persona } = await request.json();
    if (!isDemoPersona(persona)) {
      return NextResponse.json({ error: "Unknown demo persona" }, { status: 400 });
    }

    const limited = await enforceRateLimit(request, { name: "demo-login", max: 30, windowSeconds: 15 * 60 });
    if (limited) return limited;

    const userId = await signInAs(DEMO_PERSONAS[persona].email);
    return await buildLoginResponse(userId);
  } catch (error) {
    console.error("Error during demo login:", error);
    return NextResponse.json({ error: "Demo sign-in is unavailable right now" }, { status: 500 });
  }
}
