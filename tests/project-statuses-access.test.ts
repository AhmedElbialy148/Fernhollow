import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The board draws one column per status, so whoever can open it must be able to read them. */

const state = vi.hoisted(() => ({ permissions: {} as Record<string, unknown>, writes: 0 }));

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({
    getPrincipal: async () => ({ id: "u1", roles: [], isInternal: false, modulePermissions: state.permissions, orgMemberships: [] }),
  }),
}));
vi.mock("@/lib/supabase/server", () => {
  const list = { data: [{ id: "s1", name: "For Sale" }], count: 1, error: null };
  const query = { select: () => query, order: () => query, range: async () => list };
  return {
    createClient: vi.fn(),
    createAdminClient: async () => ({ from: () => ({ ...query, insert: () => { state.writes++; return query; } }) }),
  };
});

import { GET, POST } from "@/app/api/project-statuses/route";

const call = (handler: typeof GET, method: string) =>
  handler(
    new Request("http://test/api/project-statuses", { method, ...(method === "POST" && { body: '{"name":"X"}' }) }) as NextRequest,
    { params: Promise.resolve({}) },
  );

describe("project statuses", () => {
  beforeEach(() => {
    state.writes = 0;
  });

  it.each(["project_board", "dropdown_configuration"])("can be read with view access to %s", async (module) => {
    state.permissions = { [module]: { can_view: true } };
    const response = await call(GET, "GET");
    expect(response.status).toBe(200);
    expect((await response.json()).data).toHaveLength(1);
  });

  it("cannot be read without access to either page", async () => {
    state.permissions = { investors: { can_view: true }, project_board: { can_view: false } };
    expect((await call(GET, "GET")).status).toBe(403);
  });

  it("cannot be created by someone who only works on the board", async () => {
    state.permissions = { project_board: { can_view: true, can_create: true, can_edit: true }, dropdown_configuration: { can_view: true } };
    expect((await call(POST, "POST")).status).toBe(403);
    expect(state.writes).toBe(0);
  });
});
