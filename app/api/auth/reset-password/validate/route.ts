import { createAdminClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, { name: 'validate-reset', max: 20, windowSeconds: 15 * 60 });
  if (limited) return limited;

  try {
    const { token } = await req.json();

    if (!token) {
      return NextResponse.json({ success: false, message: 'Reset token is required' }, { status: 400 });
    }

    const supabaseAdmin = await createAdminClient();

    // Verify token (from tokens table, using token column)
    const { data: tokenRow, error: tokenError } = await supabaseAdmin
      .from('tokens')
      .select('*')
      .eq('id', token)
      .single();

    if (tokenError || !tokenRow) {
      return NextResponse.json({ success: false, message: 'Invalid reset token' }, { status: 400 });
    }

    const isExpired = tokenRow.expires_at && new Date(tokenRow.expires_at as string).getTime() < Date.now();
    if ((tokenRow as any).used) {
      return NextResponse.json({ success: false, message: 'Reset token has already been used' }, { status: 400 });
    }
    if (isExpired) {
      return NextResponse.json({ success: false, message: 'Reset token has expired' }, { status: 400 });
    }
    // SECURITY (F-10): don't expose the user_id — the client only needs to know
    // the token is valid; the user is resolved server-side from the token on reset.
    return NextResponse.json({
      success: true,
      message: 'Token is valid'
    }, { status: 200 });
  } catch (error) {
    console.error('💥 Error validating reset token:', error);
    console.error('📊 Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    return NextResponse.json({ success: false, message: 'Failed to validate reset token' }, { status: 500 });
  }
} 