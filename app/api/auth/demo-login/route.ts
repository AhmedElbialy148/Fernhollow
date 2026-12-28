import { NextResponse, type NextRequest } from "next/server";
import { buildLoginResponse } from "@/lib/auth/login-response";
import { DEMO_MODE, DEMO_PERSONAS, isDemoPersona } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient, createClient } from "@/lib/supabase/server";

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

    const admin = await createAdminClient();
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email: DEMO_PERSONAS[persona].email,
    });
    if (linkError) throw linkError;

    const supabase = await createClient();
    const { data, error } = await supabase.auth.verifyOtp({
      type: "magiclink",
      token_hash: link.properties.hashed_token,
    });
    if (error || !data.user) throw error ?? new Error("No user returned");

    return await buildLoginResponse(data.user.id);
  } catch (error) {
    console.error("Error during demo login:", error);
    return NextResponse.json({ error: "Demo sign-in is unavailable right now" }, { status: 500 });
  }
}
