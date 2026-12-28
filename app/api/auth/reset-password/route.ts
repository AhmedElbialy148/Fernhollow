import { createAdminClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { DEMO_MODE, DEMO_READ_ONLY_MESSAGE } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";

/**
 * @file app/api/auth/reset-password/route.ts
 * Completes the password-reset flow: validates the password, spends the reset token
 * exactly once, and sets the new password on the Supabase auth user. Public (no
 * session), so it does not use `defineRoute` guards.
 */

/**
 * POST /api/auth/reset-password — body `{ password, token }`.
 *
 * The token is claimed with a single conditional update (`used = false` and not expired)
 * *before* the password changes, so two concurrent requests can never both spend it. If
 * the password update then fails, the claim is released so the user can retry.
 *
 * @param req - the incoming request
 * @returns 200 on success; 400 for a weak password or an invalid, used or expired token; 500 otherwise
 */
export async function POST(req: NextRequest) {
  if (DEMO_MODE) {
    return NextResponse.json({ success: false, message: DEMO_READ_ONLY_MESSAGE }, { status: 403 });
  }
  const limited = await enforceRateLimit(req, { name: 'reset-password', max: 10, windowSeconds: 15 * 60 });
  if (limited) return limited;

  try {
    const { password, token } = await req.json();
    
    // SECURITY (F-23): reject non-string passwords before length checks — a
    // numeric/array/object body would otherwise pass `.length` checks oddly or
    // throw, and must never reach the auth update.
    if (typeof password !== 'string') {
      return NextResponse.json({ success: false, message: 'Password is required' }, { status: 400 });
    }
    if (!password || password.length < 8) {
      return NextResponse.json({ success: false, message: 'Password must be at least 8 characters long' }, { status: 400 });
    }

    // Additional password validation
    if (password.length > 128) {
      return NextResponse.json({ success: false, message: 'Password is too long (maximum 128 characters)' }, { status: 400 });
    }
    
    // Check for common weak passwords
    const weakPasswords = ['password', '123456', '12345678', 'qwerty', 'abc123', 'password123'];
    if (weakPasswords.includes(password.toLowerCase())) {
      return NextResponse.json({ success: false, message: 'Please choose a stronger password' }, { status: 400 });
    }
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

    const tokenId = tokenRow.id as string;

    // Claim the token atomically before touching the password. Only one caller can flip
    // used false -> true, which closes the check-then-act race on the reads above.
    const { data: claimed, error: claimError } = await supabaseAdmin
      .from('tokens')
      .update({ used: true })
      .eq('id', tokenId)
      .eq('used', false)
      .gt('expires_at', new Date().toISOString())
      .select('id');

    if (claimError) {
      console.error('❌ Failed to claim reset token:', claimError.message);
      return NextResponse.json({ success: false, message: 'Failed to update password' }, { status: 500 });
    }
    if (!claimed || claimed.length === 0) {
      return NextResponse.json({ success: false, message: 'Reset token has already been used' }, { status: 400 });
    }

    /** Releases the claim so the user can retry the same link after a failed update. */
    async function releaseTokenClaim() {
      const { error: releaseError } = await supabaseAdmin
        .from('tokens')
        .update({ used: false })
        .eq('id', tokenId);
      if (releaseError) {
        console.error('❌ Failed to release reset token claim:', releaseError.message);
      }
    }

    // Update auth user password using user_id
    const { error } = await supabaseAdmin.auth.admin.updateUserById((tokenRow as any).user_id, { password });

    if (error) {
      await releaseTokenClaim();
      console.error('❌ Password update error:', error);
      console.error('📊 Update error details:', {
        success: false, message: error.message,
        status: error.status,
        name: error.name
      });
      
      // Handle specific error cases
      if (error.message === 'New password should be different from the old password.') {
        return NextResponse.json({ 
          success: false, message: 'Please choose a different password than your current one' 
        }, { status: 400 });
      }
      
      return NextResponse.json({ success: false, message: 'Failed to update password' }, { status: 500 });
    }

    return NextResponse.json({ 
      success: true, 
      message: 'Password updated successfully' 
    }, { status: 200 });
  } catch (error) {
    console.error('💥 Error resetting password:', error);
    console.error('📊 Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    return NextResponse.json({ error: 'Failed to reset password' }, { status: 500 });
  }
} 