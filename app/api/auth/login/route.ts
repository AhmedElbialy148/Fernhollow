import { NextResponse, type NextRequest } from "next/server";
import { buildLoginResponse } from "@/lib/auth/login-response";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";

/** POST /api/auth/login — body `{ email, password }`. */
export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json();
    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const limited = await enforceRateLimit(request, {
      name: "login",
      max: 10,
      windowSeconds: 15 * 60,
      subject: email,
    });
    if (limited) return limited;

    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      return NextResponse.json({ error: error?.message ?? "Authentication failed" }, { status: 401 });
    }

    return await buildLoginResponse(data.user.id);
  } catch (error) {
    console.error("Error during login:", error);
    return NextResponse.json({ error: "Failed to login" }, { status: 500 });
  }
}
