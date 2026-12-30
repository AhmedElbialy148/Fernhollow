import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

/**
 * POST /api/auth/logout
 * Signs out the current user and clears Supabase session cookies from the response.
 * We must clear the auth cookie on the response we return so the browser drops the session.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    // Only this browser's session. The default ends every session of the account, and demo
    // visitors share accounts.
    await supabase.auth.signOut({ scope: "local" });

    // Ensure the auth cookie is cleared on the response we return.
    // signOut() triggers setAll(), but the response we return must include the cleared cookie.
    // F-21: clear ALL Supabase cookies, not just `*-auth-token`. The session is
    // split across several `sb-*` cookies (auth token, refresh token, code
    // verifier, chunked variants); leaving the others behind keeps reusable
    // session material in the browser after logout.
    const cookieStore = await cookies();
    const supabaseCookieNames = cookieStore
      .getAll()
      .filter((c) => c.name.startsWith("sb-"))
      .map((c) => c.name);
    for (const name of supabaseCookieNames) {
      cookieStore.delete(name);
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: unknown) {
    console.error("[auth/logout] Error:", error);
    return NextResponse.json(
      { error: "Failed to sign out" },
      { status: 500 }
    );
  }
}
