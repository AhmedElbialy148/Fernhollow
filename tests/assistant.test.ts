import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { tool } from "@langchain/core/tools";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ModuleKey } from "@/lib/constants";

const state = vi.hoisted(() => ({
  principal: null as Record<string, unknown> | null,
  rpc: vi.fn(),
  from: vi.fn(),
}));

vi.mock("@/lib/demo", async (original) => ({ ...(await original<object>()), DEMO_MODE: true }));
vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({ getPrincipal: async () => state.principal }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: async () => ({ rpc: state.rpc, from: state.from }),
}));

import { runAssistant } from "@/lib/assistant/agent";
import { shapeResult } from "@/lib/assistant/shape-result";
import { ASSISTANT_TOOLS, buildTools } from "@/lib/assistant/tools";
import type { AssistantEvent } from "@/lib/assistant/types";
import { requireAuth } from "@/shared/api/guards/rbac";
import { defineRoute } from "@/shared/api/run-route";
import { POST as chat } from "@/app/api/assistant/chat/route";

const INVESTOR_ORG = "019c0000-0000-7000-8000-00000000000a";
const OTHER_ORG = "019c0000-0000-7000-8000-00000000000b";

const view = { can_view: true, can_create: false, can_edit: false, can_delete: false };

function signInAsInvestor(modulePermissions = {}) {
  state.principal = {
    id: "u1",
    roles: [],
    isInternal: false,
    modulePermissions,
    orgMemberships: [{ org_id: INVESTOR_ORG, org: { name: "Alder Trust" } }],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  signInAsInvestor();
});

/** Replies with a fixed script, so a test states exactly what the model does. */
class ScriptedModel extends BaseChatModel {
  prompts: BaseMessage[][] = [];
  constructor(private script: (call: number) => AIMessage) {
    super({});
  }
  _llmType() {
    return "scripted";
  }
  bindTools() {
    return this;
  }
  async _generate(messages: BaseMessage[]) {
    this.prompts.push(messages);
    const message = this.script(this.prompts.length);
    return { generations: [{ message, text: message.text }] };
  }
}

const callTool = (name: string, n = 1) =>
  new AIMessage({ content: "", tool_calls: [{ id: `c${n}`, name, args: {} }] });

async function run(model: ScriptedModel, tools: ReturnType<typeof buildTools>) {
  const events: AssistantEvent[] = [];
  for await (const event of runAssistant({
    model,
    tools,
    messages: [{ role: "user", content: "How many projects do I have?" }],
    orgNames: ["Alder Trust"],
    isInternal: false,
  })) {
    events.push(event);
  }
  return events;
}

const answerOf = (events: AssistantEvent[]) => events.map((e) => (e.type === "text" ? e.text : "")).join("");

describe("agent loop", () => {
  it("calls a tool and answers from its result", async () => {
    const count = tool(async () => '{"total":7}', { name: "search_projects", description: "x", schema: z.object({}) });
    const model = new ScriptedModel((n) => (n === 1 ? callTool("search_projects") : new AIMessage("You have 7 projects.")));

    const events = await run(model, [count]);

    expect(events[0]).toEqual({ type: "tool", label: "Searching properties" });
    expect(answerOf(events)).toBe("You have 7 projects.");
    expect(model.prompts[1].at(-1)?.text).toBe('{"total":7}');
  });

  it("tells the model when a tool throws, without the internal error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = tool(
      async () => {
        throw new Error("secret connection string");
      },
      { name: "search_projects", description: "x", schema: z.object({}) },
    );
    const model = new ScriptedModel((n) => (n === 1 ? callTool("search_projects") : new AIMessage("Could not load.")));

    expect(answerOf(await run(model, [broken]))).toBe("Could not load.");
    expect(model.prompts[1].at(-1)?.text).not.toContain("secret");
  });

  it("stops a model that never answers", async () => {
    const loop = tool(async () => "{}", { name: "search_projects", description: "x", schema: z.object({}) });
    const model = new ScriptedModel((n) => callTool("search_projects", n));

    const events = await run(model, [loop]);

    expect(model.prompts).toHaveLength(8);
    expect(answerOf(events)).not.toBe("");
  });
});

describe("tool access", () => {
  const find = (name: string, permissions = {}) => buildTools(permissions).find((t) => t.name === name);

  it("runs with the investor's own access", async () => {
    state.rpc.mockResolvedValue({ data: { data: [], total: 0, uniqueValues: {} }, error: null });
    const eq = vi.fn();
    state.from.mockReturnValue({ select: () => ({ in: async () => ({ data: [] }), eq }) });

    await find("search_projects")!.invoke({ search: "Alder" });

    expect(state.rpc).toHaveBeenCalledWith(
      "get_projects_with_facets",
      expect.objectContaining({ p_is_internal: false, p_user_org_ids: [INVESTOR_ORG], p_search: "Alder" }),
    );
  });

  it("does not let an investor ask for another investor's records", async () => {
    signInAsInvestor({ [ModuleKey.INVESTORS]: view });
    const range = vi.fn().mockResolvedValue({ data: [], count: 0, error: null });
    const query = { order: () => query, in: vi.fn(() => query), range };
    state.from.mockReturnValue({ select: () => query });

    await find("list_allocations")!.invoke({ investor_ids: [OTHER_ORG] });

    expect(query.in).toHaveBeenCalledTimes(1);
    expect(query.in).toHaveBeenCalledWith("investor_org_id", [INVESTOR_ORG]);
  });

  it("offers a module's tools only to users who can view it", () => {
    expect(find("list_users")).toBeUndefined();
    expect(find("list_users", { [ModuleKey.USER_MANAGEMENT]: view })).toBeDefined();
  });

  it("lets board viewers look up the board's status names", () => {
    expect(find("list_project_statuses", {})).toBeUndefined();
    expect(find("list_project_statuses", { [ModuleKey.PROJECT_BOARD]: view })).toBeDefined();
  });

  it("is still refused by the route if a hidden tool is called", async () => {
    const result = await find("list_users", { [ModuleKey.USER_MANAGEMENT]: view })!.invoke({});
    expect(result).toContain("does not have access");
    expect(state.from).not.toHaveBeenCalled();
  });
});

describe("tool coverage", () => {
  /** GET routes the assistant deliberately has no tool for. */
  const EXCLUDED: Record<string, string> = {
    "projects/route.ts": "projects/with-facets returns the same projects, already summarized",
  };

  it("has a tool for every GET route", () => {
    const api = join(__dirname, "../app/api");
    const getRoutes = readdirSync(api, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.name === "route.ts")
      .map((entry) => join(entry.parentPath, entry.name))
      .filter((file) => /export (const|async function) GET\b/.test(readFileSync(file, "utf8")))
      .map((file) => relative(api, file).replaceAll("\\", "/"));
    const source = readFileSync(join(__dirname, "../lib/assistant/tools.ts"), "utf8");
    const missing = getRoutes.filter((r) => !source.includes(`@/app/api/${r.replace(/\.ts$/, "")}"`));

    expect(getRoutes.length).toBeGreaterThan(20);
    expect(missing.sort()).toEqual(Object.keys(EXCLUDED).sort());
  });

  it("has unique tool names", () => {
    expect(new Set(ASSISTANT_TOOLS.map((t) => t.name)).size).toBe(ASSISTANT_TOOLS.length);
  });
});

describe("shapeResult", () => {
  it("removes contact details but keeps a property's address", () => {
    const text = shapeResult({
      address: "1 Alder Rd",
      contact_info: "a@b.example",
      owner: { name: "Jo", email: null, phone: "555", address: "Home St" },
    });
    expect(JSON.parse(text)).toEqual({ address: "1 Alder Rd", owner: { name: "Jo" } });
  });

  it("labels monthly rates and falls back to the investor's maturity date", () => {
    const text = shapeResult({
      interest_rate_percentage: 1,
      investment_type: "monthly interest",
      note_maturity_date: null,
      investor_org: { name: "Alder Trust", note_expiration_date: "2027-04-15" },
    });
    expect(JSON.parse(text)).toMatchObject({ interest_rate: "1% per month", maturity_date: "2027-04-15" });
  });

  it("shortens long lists, keeps the totals and says so", () => {
    const data = Array.from({ length: 500 }, (_, i) => ({ n: i, text: "x".repeat(200) }));
    const text = shapeResult({ data, total: 900 });
    const result = JSON.parse(text);
    expect(text.length).toBeLessThanOrEqual(24_000);
    expect(result.total).toBe(900);
    expect(result.note).toContain(`first ${result.data.length} of 500`);
  });
});

describe("demo mode", () => {
  const post = (body: unknown) =>
    new NextRequest("http://localhost/api/x", { method: "POST", body: JSON.stringify(body) });
  const params = { params: Promise.resolve({}) };
  const question = { messages: [{ role: "user", content: "Hi" }] };

  it("refuses writes on a route that does not opt in", async () => {
    const write = defineRoute({ guards: [requireAuth()], handler: () => new Response("changed") });
    expect((await write(post({}), params)).status).toBe(403);
  });

  it("requires a session, a valid body and a working limiter", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GOOGLE_API_KEY", "test");
    expect((await chat(post({ messages: [{ role: "system", content: "x" }] }), params)).status).toBe(400);

    state.rpc.mockResolvedValue({ data: null, error: { message: "limiter down" } });
    expect((await chat(post(question), params)).status).toBe(429);

    state.principal = null;
    expect((await chat(post(question), params)).status).toBe(401);
    vi.unstubAllEnvs();
  });
});
