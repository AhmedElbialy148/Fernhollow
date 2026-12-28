import { NextResponse } from "next/server";
import { loadUserContext } from "@/lib/utils-server";

/**
 * The body returned after any successful sign-in: profile, memberships and merged module
 * permissions. The session itself travels only in the cookies set by Supabase,
 * never in the JSON.
 */
export async function buildLoginResponse(userId: string): Promise<NextResponse> {
  const ctx = await loadUserContext(userId, { includePermissions: true });
  if (!ctx) {
    return NextResponse.json({ error: "User profile not found" }, { status: 404 });
  }
  const { org_memberships, permissions, ...user } = ctx;
  return NextResponse.json({ user, memberships: org_memberships, permissions });
}
