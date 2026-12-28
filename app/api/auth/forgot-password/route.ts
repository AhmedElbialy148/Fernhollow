import { createAdminClient } from "@/lib/supabase/server";
import { callGAS, handleGASError } from "@/utils/gas-api";
import { DEMO_MODE, DEMO_READ_ONLY_MESSAGE } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";

/**
 * @file app/api/auth/forgot-password/route.ts
 * Starts the password-reset flow: creates a `tokens` row for the user and emails a
 * link to `/auth/reset-password?token=…` through the Google Apps Script web app.
 * Public (no session), so it does not use `defineRoute` guards.
 */

/**
 * POST /api/auth/forgot-password — body `{ email }`.
 *
 * @param req - the incoming request
 * @returns 200 on success (also for unknown emails, to prevent enumeration), 400 on bad input
 */
export async function POST(req: NextRequest) {
  if (DEMO_MODE) return NextResponse.json({ error: DEMO_READ_ONLY_MESSAGE }, { status: 403 });

  try {
    const { email } = await req.json();
    
    if (!email) {
      return NextResponse.json({ error: 'Email is required' }, { status: 400 });
    }

    // Basic email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json({ error: 'Invalid email format' }, { status: 400 });
    }

    const emailKey = email.toLowerCase().trim();
    const limited = await enforceRateLimit(req, {
      name: 'forgot-password',
      max: 3,
      windowSeconds: 15 * 60,
      subject: emailKey,
    });
    if (limited) return limited;

    // Manual token-based flow
    const supabaseAdmin = await createAdminClient();

    // Try to find user by email (without leaking existence).
    // SECURITY (F-08): never reveal whether an account exists. When no user
    // matches, short-circuit to the SAME generic 200 the success path returns,
    // so a known and an unknown email are indistinguishable to the caller.
    let targetUserId: string | null = null;
    try {
      const { data: existingUser, error: listError } = await supabaseAdmin.from('users').select('id').eq('email', emailKey).single();
      if (!existingUser || listError) {
        return NextResponse.json({
          success: true,
          message: 'If an account with that email exists, a password reset link has been sent.'
        }, { status: 200 });
      }
      targetUserId = existingUser.id;
    } catch (error) {
      console.error('❌ Failed to find user by email', error);
      return NextResponse.json({
        success: true,
        message: 'If an account with that email exists, a password reset link has been sent.'
      }, { status: 200 });
    }

    const expiresMs = Number(process.env.RESET_TOKEN_TTL_MS || 2 * 60 * 60 * 1000); // default 2h
    const expiresAt = new Date(Date.now() + expiresMs).toISOString();

    const { data: createdToken, error: insertError } = await supabaseAdmin
      .from('tokens')
      .insert({
        // token: randomUUID().toString(),
        user_id: targetUserId,
        expires_at: expiresAt,
        used: false,
        type: 'password_reset',
      })
      .select('*')
      .single();

    if (insertError || !createdToken) {
      console.error('❌ Failed creating password reset token', insertError);
      return NextResponse.json({ error: 'Failed to create password reset token' }, { status: 500 });
    }

    // SECURITY (F-09): do NOT log the reset URL (it embeds the reset token) or
    // the target email — logs are a credential-leak surface.
    // The page lives at app/auth/reset-password. It must stay under /auth so the proxy
    // treats it as public; a signed-out user following the email link is otherwise
    // redirected to the login page and never sees the form.
    const passwordResetUrl = `${process.env.NEXT_PUBLIC_APP_URL}/auth/reset-password?token=${createdToken.id.toString()}`;

    // Call Google Apps Script to send email with password reset link
    const gasPayload = {
      action: 'send-password-reset-email',
      data: {
        email: email,
        passwordResetUrl: passwordResetUrl
      }
    };

    const gasResult = await callGAS(gasPayload, 'send password reset email');
    if(!gasResult.success){
      const errorDetails = handleGASError(gasResult, 'send password reset email');
      return NextResponse.json(errorDetails, { status: 500 });
    }


    // Always return success to prevent enumeration
    return NextResponse.json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.'
    }, { status: 200 });
  } catch (error) {
    console.error('💥 Unexpected error in forgot password:', error);
    console.error('📊 Error stack:', error instanceof Error ? error.stack : 'No stack trace');
    return NextResponse.json({ 
      success: true, 
      message: 'If an account with that email exists, a password reset link has been sent.' 
    }, { status: 200 });
  }
} 