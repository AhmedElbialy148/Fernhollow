import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INTERNAL_ORG_ID, ModuleKey } from "@/lib/constants";
import type { ApiCall } from "@/lib/assistant/api-call";

const uuid = (n: number) => `019c0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [PROJECT, OTHER_PROJECT, ALLOCATION, PAYMENT, COMPANY, INVESTOR, LENDER, REALTOR, STATUS, TITLE] = Array.from({ length: 10 }, (_, i) => uuid(i + 1));

/** What each GET route returns. */
const rows: Record<string, unknown> = {};

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(), createAdminClient: vi.fn() }));
vi.mock("@/lib/assistant/api-call", async (original) => ({
  ...(await original<object>()),
  callApi: async ({ path, query }: ApiCall) => {
    const row = rows[query?.org_ids ? `investors/${query.org_ids}` : path];
    return row ? Response.json(row) : Response.json({ error: "Not found" }, { status: 404 });
  },
}));

import { runAssistant } from "@/lib/assistant/agent";
import { buildChangeTools, CHANGE_TOOLS } from "@/lib/assistant/change-tools";
import type { AssistantEvent, ChatMessage, ProposedChange } from "@/lib/assistant/types";

const all = { can_view: true, can_create: true, can_edit: true, can_delete: true };
const everything = Object.fromEntries(Object.values(ModuleKey).map((key) => [key, all]));

async function propose(name: string, args: object): Promise<{ change?: ProposedChange; content: string }> {
  const message = await buildChangeTools(everything)
    .find((t) => t.name === name)!
    .invoke({ type: "tool_call", id: "c1", name, args });
  return { change: message.artifact, content: message.content };
}

beforeEach(() => {
  const project = { id: PROJECT, address: "1 Alder Rd", company_id: COMPANY, purchase_price: "100000.00", project_status_id: STATUS, allocations: [] };
  Object.assign(rows, {
    [`projects/${PROJECT}`]: project,
    [`projects/${OTHER_PROJECT}`]: { ...project, id: OTHER_PROJECT, address: "2 Birch St" },
    [`allocations/${ALLOCATION}`]: {
      id: ALLOCATION, allocation_amount: 50000, interest_rate_percentage: 12, investment_type: "compounded interest",
      note_maturity_date: "2027-01-31", investor_org: { name: "Alder Trust" }, project, transactions: [],
    },
    [`transactions/${PAYMENT}`]: { id: PAYMENT, amount: 500, transfer_date: "2026-12-01", to_org: { name: "Alder Trust" }, allocation: { project } },
    [`companies/${COMPANY}`]: { id: COMPANY, name: "Oakline" },
    [`title-companies/${TITLE}`]: { id: TITLE, name: "Clear Title" },
    [`project-statuses/${STATUS}`]: { id: STATUS, name: "For Sale", is_default: false },
    [`orgs/${LENDER}`]: { id: LENDER, name: "Cedar Lending", org_types: ["lender"] },
    [`orgs/${REALTOR}`]: { id: REALTOR, name: "Maple Realty", org_types: ["realtor"] },
    [`orgs/${INTERNAL_ORG_ID}`]: { id: INTERNAL_ORG_ID, name: "Staff", org_types: ["internal"] },
    [`investors/${INVESTOR}`]: { data: [{ id: INVESTOR, name: "Alder Trust" }] },
  });
});

/** One valid call per route a change tool can propose. */
const SAMPLES: [tool: string, args: object, route: string][] = [
  ["create_project", { address: "3 Cedar Ln", company_id: COMPANY }, "POST projects"],
  ["update_project", { id: PROJECT, purchase_price: 90000 }, "PUT projects/[id]"],
  ["delete_project", { id: PROJECT }, "DELETE projects/[id]"],
  ["close_project", { id: PROJECT }, "POST projects/[id]/close"],
  ["create_allocation", { investor_org_id: INVESTOR, project_id: PROJECT, allocation_amount: 1, interest_rate_percentage: 8, investment_date: "2026-12-05" }, "POST allocations"],
  ["update_allocation", { id: ALLOCATION, note_maturity_date: "2028-02-01" }, "PUT allocations/[id]"],
  ["delete_allocation", { id: ALLOCATION }, "DELETE allocations/[id]"],
  ["move_allocation", { id: ALLOCATION, destinations: [{ project_id: OTHER_PROJECT, principal: 100 }] }, "POST allocations/[id]/reallocate"],
  ["capitalize_allocation", { id: ALLOCATION }, "POST allocations/[id]/rebase"],
  ["create_payment", { to_org_id: INVESTOR, project_id: PROJECT, amount: 250 }, "POST transactions"],
  ["update_payment", { id: PAYMENT, amount: 600 }, "PUT transactions/[id]"],
  ["delete_payment", { id: PAYMENT }, "DELETE transactions/[id]"],
  ["create_list_item", { list: "company", name: "New Co" }, "POST companies"],
  ["create_list_item", { list: "title_company", name: "New Title" }, "POST title-companies"],
  ["create_list_item", { list: "project_status", name: "Paused", include_in_arv: false }, "POST project-statuses"],
  ["update_list_item", { list: "company", id: COMPANY, name: "Oakline 2" }, "PUT companies/[id]"],
  ["update_list_item", { list: "title_company", id: TITLE, name: "Clear" }, "PUT title-companies/[id]"],
  ["update_list_item", { list: "project_status", id: STATUS, is_default: true }, "PUT project-statuses/[id]"],
  ["delete_list_item", { list: "company", id: COMPANY }, "DELETE companies/[id]"],
  ["delete_list_item", { list: "title_company", id: TITLE }, "DELETE title-companies/[id]"],
  ["delete_list_item", { list: "project_status", id: STATUS }, "DELETE project-statuses/[id]"],
  ["update_organization", { id: LENDER, name: "Cedar Bank" }, "PUT orgs/[id]"],
  ["delete_organization", { id: LENDER }, "DELETE orgs/[id]"],
];

/** Write routes the assistant deliberately has no tool for. */
const EXCLUDED: Record<string, string> = {
  "PUT allocations/bulk": "same as several update_allocation calls",
  "PATCH projects/manual-sort": "drag-and-drop order on the board; update_project changes the status",
  "POST project-statuses/reorder": "drag-and-drop order on the Configuration page",
  "POST orgs": "creates a sign-in for investors and realtors, and needs contact details the model must not see",
  "PUT orgs/[id]/realtor": "contact details and sign-in email",
  "DELETE orgs/[id]/realtor": "deletes sign-ins",
  "POST org-members": "grants access",
  "POST roles": "grants access",
  "POST users": "creates a sign-in and needs a password",
  "PUT users/[id]": "contact details, sign-in email and role",
  "DELETE users/[id]": "deletes a sign-in",
  "PATCH users/me": "contact details and password",
  "POST admin/csv-import": "replaces all data from uploaded files",
  "POST assistant/chat": "this chat",
};

describe("change tools", () => {
  it.each(SAMPLES)("%s %j proposes %s", async (name, args, route) => {
    const { change, content } = await propose(name, args);
    expect(content).toContain("not saved");
    const path = change!.request.path.replace("/api/", "").replace(/[0-9a-f-]{36}/, "[id]");
    expect(`${change!.request.method} ${path}`).toBe(route);
  });

  it("covers every write route or says why not", () => {
    const api = join(__dirname, "../app/api");
    const routes = readdirSync(api, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.name === "route.ts" && !relative(api, entry.parentPath).startsWith("auth"))
      .flatMap((entry) => {
        const source = readFileSync(join(entry.parentPath, entry.name), "utf8");
        const path = relative(api, entry.parentPath).replaceAll("\\", "/");
        return [...source.matchAll(/export (?:const|async function) (POST|PUT|PATCH|DELETE)\b/g)].map((m) => `${m[1]} ${path}`);
      });
    expect(routes.sort()).toEqual([...SAMPLES.map((s) => s[2]), ...Object.keys(EXCLUDED)].sort());
    expect(new Set(SAMPLES.map((s) => s[0])).size).toBe(CHANGE_TOOLS.length);
  });

  it("has no way to write", () => {
    for (const file of ["change-tools.ts", "tools.ts", "api-call.ts"]) {
      const source = readFileSync(join(__dirname, "../lib/assistant", file), "utf8");
      expect(source).not.toMatch(/import \{[^}]*\b(POST|PUT|PATCH|DELETE)\b[^}]*\} from|createAdminClient/);
    }
  });

  it("offers nothing to someone who can only view, and only permitted changes to others", () => {
    const view = { can_view: true, can_create: false, can_edit: false, can_delete: false };
    expect(buildChangeTools({ [ModuleKey.PROJECT_BOARD]: view, [ModuleKey.INVESTORS]: view })).toEqual([]);
    const names = buildChangeTools({ [ModuleKey.PROJECT_BOARD]: { ...view, can_edit: true } }).map((t) => t.name);
    expect(names).toEqual(["update_project", "close_project"]);
  });

  it("shows stored values and names, and leaves out what stays the same", async () => {
    const { change } = await propose("update_project", { id: PROJECT, purchase_price: 90000.5, company_id: COMPANY });
    expect(change).toMatchObject({
      title: "Edit property 1 Alder Rd",
      details: [{ label: "Purchase price", from: "$100,000.00", to: "$90,000.50" }],
      request: { body: { purchase_price: 90000.5 } },
    });
  });

  it("sends allocation dates the way the route reads them, and shows the defaults it fills in", async () => {
    const { change } = await propose(...(SAMPLES[4].slice(0, 2) as [string, object]));
    expect(change!.request.body).toMatchObject({ investment_date: "05/12/2026", company_id: COMPANY, investment_type: "annual interest" });
    expect(change!.details).toContainEqual({ label: "Interest type", to: "annual interest" });
    expect(change!.details).toContainEqual({ label: "Investment date", to: "Dec 5, 2026" });
  });

  it.each([
    ["an unknown record", "delete_project", { id: uuid(99) }],
    ["an edit that changes nothing", "update_project", { id: PROJECT, purchase_price: 100000 }],
    ["the staff organization", "delete_organization", { id: INTERNAL_ORG_ID }],
    ["a realtor, whose sign-ins would go too", "delete_organization", { id: REALTOR }],
    ["a status setting on a company", "update_list_item", { list: "company", id: COMPANY, is_default: true }],
  ])("refuses %s", async (_, name, args) => {
    const { change, content } = await propose(name, args);
    expect(change).toBeUndefined();
    expect(JSON.parse(content).error).toBeTruthy();
  });

  it("refuses to delete a property with active investments", async () => {
    Object.assign(rows[`projects/${PROJECT}`] as object, { allocations: [{ status: "active" }] });
    expect((await propose("delete_project", { id: PROJECT })).change).toBeUndefined();
  });

  it("rejects dates that do not exist", async () => {
    await expect(propose("update_project", { id: PROJECT, sale_date: "2026-13-45" })).rejects.toThrow();
  });
});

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

async function run(model: ScriptedModel, messages: ChatMessage[], permissions = everything) {
  const events: AssistantEvent[] = [];
  const tools = buildChangeTools(permissions);
  for await (const event of runAssistant({ model, tools, messages, orgNames: ["Staff"], isInternal: true })) events.push(event);
  return events;
}

describe("changes in a conversation", () => {
  it("sends the card to the chat, and asks for a check even if the model says nothing", async () => {
    const call = new AIMessage({ content: "", tool_calls: [{ id: "c1", name: "delete_project", args: { id: PROJECT } }] });
    const events = await run(new ScriptedModel((n) => (n === 1 ? call : new AIMessage(""))), [{ role: "user", content: "Delete 1 Alder Rd" }]);

    expect(events.map((e) => e.type)).toEqual(["tool", "change", "text"]);
    expect(events[1]).toMatchObject({ change: { title: "Delete property 1 Alder Rd", isDestructive: true } });
    expect(events[2]).toMatchObject({ text: expect.stringContaining("confirm") });
  });

  it("tells the model what became of earlier changes", async () => {
    const model = new ScriptedModel(() => new AIMessage("Ok"));
    await run(model, [
      { role: "user", content: "Add 3 Cedar Ln" },
      { role: "assistant", content: "Please confirm.", changes: [{ title: "Add property 3 Cedar Ln", status: "saved", recordId: PROJECT }] },
      { role: "user", content: "Now add an investment" },
    ]);
    const last = model.prompts[0].at(-1)!.text;
    expect(last).toContain(`"Add property 3 Cedar Ln" was confirmed by the user and saved (id ${PROJECT}).`);
    expect(last).toContain("Now add an investment");
  });

  it("tells the model when this user can only view", async () => {
    const model = new ScriptedModel(() => new AIMessage("Ok"));
    await run(model, [{ role: "user", content: "Hi" }], {});
    expect(model.prompts[0][0].text).toContain("can only view information");
  });
});
