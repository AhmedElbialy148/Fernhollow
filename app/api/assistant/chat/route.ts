import { NextResponse } from "next/server";
import { z } from "zod";
import { createAssistantModel, isAssistantConfigured, runAssistant } from "@/lib/assistant/agent";
import { buildChangeTools } from "@/lib/assistant/change-tools";
import { buildTools } from "@/lib/assistant/tools";
import {
  CHANGE_STATUSES,
  MAX_ANSWER_CHARS,
  MAX_CHANGE_TITLE_CHARS,
  MAX_CHANGES_PER_ANSWER,
  MAX_HISTORY_MESSAGES,
  MAX_QUESTION_CHARS,
  type AssistantEvent,
} from "@/lib/assistant/types";
import { DEMO_MODE } from "@/lib/demo";
import { enforceRateLimit } from "@/lib/rate-limit";
import { asAppPrincipal, requireAuth } from "@/shared/api/guards/rbac";
import { defineRoute } from "@/shared/api/run-route";

export const maxDuration = 60;
/** Stop shortly before the platform would, so the user gets a message instead of a cut-off answer. */
const TIME_LIMIT_MS = 55_000;

const HOUR = 60 * 60;

const bodySchema = z.object({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.object({ role: z.literal("user"), content: z.string().trim().min(1).max(MAX_QUESTION_CHARS) }),
        z.object({
          role: z.literal("assistant"),
          content: z.string().max(MAX_ANSWER_CHARS),
          changes: z
            .array(
              z.object({
                title: z.string().max(MAX_CHANGE_TITLE_CHARS),
                status: z.enum(CHANGE_STATUSES),
                recordId: z.uuid().optional(),
              }),
            )
            .max(MAX_CHANGES_PER_ANSWER)
            .optional(),
        }),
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
 * because the assistant never writes: it proposes changes, and the browser sends the confirmed
 * ones to the normal routes. The demo limits are tighter because anyone can sign in.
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

    const timeLimit = AbortSignal.timeout(TIME_LIMIT_MS);
    const events = runAssistant({
      model: createAssistantModel(),
      tools: [...buildTools(principal.modulePermissions), ...buildChangeTools(principal.modulePermissions)],
      messages: parsed.data.messages,
      orgNames: principal.orgMemberships.map((m) => m.org.name),
      isInternal: principal.isInternal,
      trace: DEMO_MODE || principal.isInternal,
      signal: AbortSignal.any([request.signal, timeLimit]),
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
          const message = timeLimit.aborted
            ? "This took too long. Please try again, or ask for one thing at a time."
            : friendlyError(error);
          controller.enqueue(line({ type: "error", message }));
        }
        controller.close();
      },
    });

    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  },
});
