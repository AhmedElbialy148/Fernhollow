import { NextResponse } from "next/server";
import { z } from "zod";
import { createAssistantModel, isAssistantConfigured, runAssistant } from "@/lib/assistant/agent";
import { buildTools } from "@/lib/assistant/tools";
import {
  MAX_ANSWER_CHARS,
  MAX_HISTORY_MESSAGES,
  MAX_QUESTION_CHARS,
  type AssistantEvent,
} from "@/lib/assistant/types";
import { DEMO_MODE } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";
import { asAppPrincipal, requireAuth } from "@/shared/api/guards/rbac";
import { defineRoute } from "@/shared/api/run-route";

export const maxDuration = 60;

const HOUR = 60 * 60;

const bodySchema = z.object({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.object({ role: z.literal("user"), content: z.string().trim().min(1).max(MAX_QUESTION_CHARS) }),
        z.object({ role: z.literal("assistant"), content: z.string().max(MAX_ANSWER_CHARS) }),
      ]),
    )
    .min(1)
    .max(MAX_HISTORY_MESSAGES)
    .refine((messages) => messages.at(-1)?.role === "user", "The last message must be from the user"),
});

function friendlyError(error: unknown): string {
  const { status, message } = (error ?? {}) as { status?: number; message?: string };
  if (status === 429 || /\b429\b|quota|RESOURCE_EXHAUSTED/i.test(message ?? "")) {
    return "The assistant is busy right now. Please try again in a minute.";
  }
  return "Something went wrong while answering. Please try again.";
}

/**
 * POST /api/assistant/chat — body `{ messages: [{ role, content }] }`, oldest first.
 *
 * Streams newline-delimited JSON (`AssistantEvent`). Nothing is stored. Allowed in demo mode
 * because the assistant only reads; the demo limits are tighter because anyone can sign in.
 */
export const POST = defineRoute({
  guards: [requireAuth({ allowInDemo: true })],
  handler: async function assistantChat(request, ctx) {
    if (!isAssistantConfigured()) {
      return NextResponse.json({ error: "The assistant is not set up yet." }, { status: 503 });
    }

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid message" }, { status: 400 });
    }

    const principal = asAppPrincipal(ctx.principal);
    // Demo visitors share accounts, so they are counted by IP, plus one cap for everyone.
    const limited = DEMO_MODE
      ? ((await enforceRateLimit(request, { name: "assistant", max: 15, windowSeconds: HOUR, failClosed: true })) ??
        (await enforceRateLimit(request, {
          name: "assistant-daily",
          max: 300,
          windowSeconds: 24 * HOUR,
          subject: "everyone",
          failClosed: true,
        })))
      : await enforceRateLimit(request, { name: `assistant:${principal.id}`, max: 60, windowSeconds: HOUR });
    if (limited) return limited;

    const events = runAssistant({
      model: createAssistantModel(),
      tools: buildTools(principal.modulePermissions),
      messages: parsed.data.messages,
      orgNames: principal.orgMemberships.map((m) => m.org.name),
      isInternal: principal.isInternal,
      signal: request.signal,
    });

    const encoder = new TextEncoder();
    const line = (event: AssistantEvent) => encoder.encode(`${JSON.stringify(event)}\n`);
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const event of events) controller.enqueue(line(event));
        } catch (error) {
          if (request.signal.aborted) return;
          ctx.log.error("assistant_failed", { error: error instanceof Error ? error.message : String(error) });
          controller.enqueue(line({ type: "error", message: friendlyError(error) }));
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  },
});
