/** Turns LangGraph's task events into the steps shown in the chat's graph view. */
import { AIMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import type { TraceStep } from "./types";

const MAX_DETAIL_CHARS = 4000;

/** A chunk of the "tasks" stream: one when a node starts, one with `result` or `error` when it ends. */
export interface GraphTask {
  id: string;
  name: string;
  input?: { lg_tool_call?: { name: string; args: unknown } };
  result?: { messages?: BaseMessage[] };
  error?: unknown;
}

const shorten = (text: string) =>
  text.length > MAX_DETAIL_CHARS ? `${text.slice(0, MAX_DETAIL_CHARS)}\n… shortened` : text;

function describeModelReply(message: BaseMessage | undefined): string | undefined {
  if (!AIMessage.isInstance(message)) return undefined;
  const calls = (message.tool_calls ?? []).map((call) => `${call.name}(${JSON.stringify(call.args)})`);
  return calls.length > 0 ? `Decided to call:\n${calls.join("\n")}` : message.text;
}

/**
 * @param labelOf - the readable label of a tool
 * @returns a function that maps each task chunk to a step, or to undefined for the
 *   middleware's own nodes, which only count calls
 */
export function createTracer(labelOf: (tool: string) => string) {
  const running = new Map<string, { step: TraceStep; startedAt: number }>();

  return (task: GraphTask): TraceStep | undefined => {
    const known = running.get(task.id);
    if (known) {
      running.delete(task.id);
      const reply = task.result?.messages?.at(-1);
      const isFailed = Boolean(task.error) || (ToolMessage.isInstance(reply) && reply.status === "error");
      const output = known.step.kind === "model" ? describeModelReply(reply) : reply?.text;
      return {
        ...known.step,
        status: isFailed ? "failed" : "done",
        ms: Date.now() - known.startedAt,
        output: output && shorten(output),
      };
    }

    const call = task.input?.lg_tool_call;
    if (task.name !== "model_request" && !call) return undefined;
    const step: TraceStep = call
      ? {
          id: task.id,
          kind: "tool",
          name: call.name,
          label: labelOf(call.name),
          status: "running",
          input: shorten(JSON.stringify(call.args)),
        }
      : { id: task.id, kind: "model", name: "model", label: "Gemini", status: "running" };
    running.set(task.id, { step, startedAt: Date.now() });
    return step;
  };
}
