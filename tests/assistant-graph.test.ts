import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { tool } from "@langchain/core/tools";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createAdminClient: vi.fn() }));

import { layoutGraph } from "@/features/assistant/graph-layout";
import type { AssistantTurn } from "@/features/assistant/use-assistant-chat";
import { runAssistant } from "@/lib/assistant/agent";
import { createTracer } from "@/lib/assistant/trace";
import type { TraceStep } from "@/lib/assistant/types";

class ScriptedModel extends BaseChatModel {
  calls = 0;
  _llmType() {
    return "scripted";
  }
  bindTools() {
    return this;
  }
  async _generate() {
    const message =
      this.calls++ === 0
        ? new AIMessage({
            content: "",
            tool_calls: [
              { id: "a", name: "search_projects", args: { search: "Alder" } },
              { id: "b", name: "list_companies", args: {} },
            ],
          })
        : new AIMessage("You have 7.");
    return { generations: [{ message, text: message.text }] };
  }
}

const slow = (name: string, ms: number) =>
  tool(async () => new Promise<string>((r) => setTimeout(() => r(`{"from":"${name}"}`), ms)), {
    name,
    description: "x",
    schema: z.object({ search: z.string().optional() }),
  });

async function steps(trace: boolean) {
  const out: TraceStep[] = [];
  for await (const event of runAssistant({
    model: new ScriptedModel({}),
    tools: [slow("search_projects", 60), slow("list_companies", 5)],
    messages: [{ role: "user", content: "How many?" }],
    orgNames: [],
    isInternal: true,
    trace,
  })) {
    if (event.type === "step") out.push(event.step);
  }
  return out;
}

describe("trace", () => {
  it("reports each node when it starts and when it ends, tools side by side", async () => {
    expect((await steps(true)).map((s) => `${s.name} ${s.status}`)).toEqual([
      "model running",
      "model done",
      "search_projects running",
      "list_companies running",
      "list_companies done",
      "search_projects done",
      "model running",
      "model done",
    ]);
  });

  it("carries what went in and what came back", async () => {
    const all = await steps(true);
    expect(all[1].output).toContain('search_projects({"search":"Alder"})');
    expect(all[5]).toMatchObject({ input: '{"search":"Alder"}', output: '{"from":"search_projects"}', label: "Searching properties" });
    expect(all.at(-1)!.output).toBe("You have 7.");
  });

  it("sends nothing unless asked to", async () => {
    expect(await steps(false)).toEqual([]);
  });

  it("marks a failed tool and shortens long results", () => {
    const toStep = createTracer((name) => name);
    toStep({ id: "1", name: "tools", input: { lg_tool_call: { name: "x", args: {} } } });
    const reply = new ToolMessage({ content: "y".repeat(9000), tool_call_id: "a", status: "error" });
    const step = toStep({ id: "1", name: "tools", result: { messages: [reply] } })!;
    expect(step.status).toBe("failed");
    expect(step.output!.length).toBeLessThan(4100);
  });
});

describe("graph layout", () => {
  const step = (id: string, name: string, status: TraceStep["status"], ms?: number): TraceStep => ({
    id, name, status, ms, label: name, kind: name === "model" ? "model" : "tool",
  });
  const turn = (change: Partial<AssistantTurn>): AssistantTurn => ({
    id: 1, question: "Q", answer: "", changes: [], steps: [], error: null, ...change,
  });
  const statusOf = (t: AssistantTurn | undefined, isRunning: boolean) =>
    Object.fromEntries(layoutGraph(t, isRunning).nodes.map((n) => [n.id, n.status]));

  it("shows the graph at rest before the first question", () => {
    expect(statusOf(undefined, false)).toEqual({ question: "idle", model: "idle", answer: "idle", tools: "idle" });
  });

  it("lights the running tool and its edge only", () => {
    const t = turn({ steps: [step("1", "model", "done", 900), step("2", "a", "done", 100), step("3", "a", "running"), step("4", "b", "done", 5)] });
    expect(statusOf(t, true)).toEqual({ question: "done", model: "done", answer: "idle", a: "running", b: "done" });
    const { edges, nodes } = layoutGraph(t, true);
    expect(edges.filter((e) => e.status === "running").map((e) => e.id)).toEqual(["tool-a"]);
    expect(nodes.find((n) => n.id === "a")).toMatchObject({ subtitle: "2 calls", stepId: "3" });
  });

  it("waits for the user when a change was proposed", () => {
    const change = { change: {} as never, status: "waiting" as const };
    expect(statusOf(turn({ answer: "Check", changes: [change] }), false)).toMatchObject({ confirmation: "waiting", answer: "done" });
  });

  it("shows an error or a stop on the answer", () => {
    expect(statusOf(turn({ error: "Busy" }), false).answer).toBe("failed");
    expect(statusOf(turn({}), false).answer).toBe("stopped");
  });

  it("never overlaps nodes", () => {
    const { nodes } = layoutGraph(turn({ steps: Array.from({ length: 7 }, (_, i) => step(String(i), `t${i}`, "done")) }), false);
    for (const a of nodes) for (const b of nodes) if (a !== b && a.x === b.x) expect(Math.abs(a.y - b.y)).toBeGreaterThanOrEqual(48);
  });
});
