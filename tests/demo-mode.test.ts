import { readdirSync } from "fs";
import { join, relative } from "path";
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INTERNAL_ORG_ID, ModuleKey } from "@/lib/constants";
import { DEMO_BLOCKED_MESSAGE, DEMO_INVESTOR_ORG_ID } from "@/lib/demo";

const state = vi.hoisted(() => ({ permissions: {} as object, rpc: vi.fn(), from: vi.fn() }));

vi.mock("@/lib/demo", async (original) => ({ ...(await original<object>()), DEMO_MODE: true }));
vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({
    getPrincipal: async () => ({
      id: "u1", roles: [], isInternal: true, modulePermissions: state.permissions, orgMemberships: [],
    }),
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: async () => ({ rpc: state.rpc, from: state.from }),
}));

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
const API = join(process.cwd(), "app", "api");
const WRITES = ["POST", "PUT", "PATCH", "DELETE"];

const call = async (handler: Handler, method: string, id = "x") => {
  const response = await handler(new NextRequest("http://test/api", { method, body: "{}" }), {
    params: Promise.resolve({ id }),
  });
  return { status: response.status, error: (await response.json()).error as string };
};

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions = {};
  state.rpc.mockResolvedValue({ data: true, error: null });
});

describe("demo mode writes", () => {
  it("keeps everything that touches accounts or roles locked, and opens the rest", async () => {
    const files = readdirSync(API, { recursive: true, encoding: "utf8" }).filter(
      (file) => file.endsWith("route.ts") && !/^(auth|assistant)[\\/]/.test(file),
    );
    const locked: string[] = [];
    const open: string[] = [];
    for (const file of files) {
      const route = (await import(join(API, file))) as Record<string, Handler | undefined>;
      for (const method of WRITES) {
        const handler = route[method];
        if (!handler) continue;
        // No permissions, so an open route stops at its permission check instead of writing.
        const { status, error } = await call(handler, method);
        expect(status, `${method} ${file}`).toBe(403);
        const name = `${method} ${relative(".", file).replaceAll("\\", "/").replace("/route.ts", "")}`;
        (error === DEMO_BLOCKED_MESSAGE ? locked : open).push(name);
      }
    }

    expect(locked.sort()).toEqual([
      "DELETE orgs/[id]/realtor",
      "DELETE users/[id]",
      "PATCH users/me",
      "POST admin/csv-import",
      "POST org-members",
      "POST orgs",
      "POST roles",
      "POST users",
      "PUT orgs/[id]/realtor",
      "PUT users/[id]",
    ]);
    expect(open).toHaveLength(26);
    expect(state.from).not.toHaveBeenCalled();
  }, 30_000);

  it("protects the organizations the demo depends on", async () => {
    const all = { can_view: true, can_create: true, can_edit: true, can_delete: true };
    state.permissions = { [ModuleKey.USER_MANAGEMENT]: all };
    const { PUT, DELETE } = (await import("@/app/api/orgs/[id]/route")) as unknown as Record<string, Handler>;

    expect((await call(PUT!, "PUT", INTERNAL_ORG_ID)).error).toBe(DEMO_BLOCKED_MESSAGE);
    expect((await call(DELETE!, "DELETE", INTERNAL_ORG_ID)).error).toBe(DEMO_BLOCKED_MESSAGE);
    expect((await call(DELETE!, "DELETE", DEMO_INVESTOR_ORG_ID)).error).toBe(DEMO_BLOCKED_MESSAGE);
    // Passes the guards and reaches the handler, which rejects the empty body.
    expect((await call(PUT!, "PUT", DEMO_INVESTOR_ORG_ID)).status).toBe(400);
  });

  it("limits how much one visitor can change", async () => {
    state.rpc.mockResolvedValue({ data: false, error: null });
    const { POST } = (await import("@/app/api/companies/route")) as unknown as Record<string, Handler>;
    expect((await call(POST!, "POST")).status).toBe(429);
  });
});
