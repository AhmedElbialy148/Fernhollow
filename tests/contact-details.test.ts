import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** An outsider may see contact details only for people in their own organizations. */

const state = vi.hoisted(() => ({ principal: {} as Record<string, unknown> }));

const ORGS = [{ id: "mine", name: "My Fund" }, { id: "other", name: "Other Fund" }];
const USERS = [
  { id: "me", email: "me@mine.example", phone: "1" },
  { id: "colleague", email: "colleague@mine.example", phone: "2" },
  { id: "stranger", email: "stranger@other.example", phone: "3" },
];
const MEMBERS = [
  { org_id: "mine", user_id: "me" },
  { org_id: "mine", user_id: "colleague" },
  { org_id: "other", user_id: "colleague" },
  { org_id: "other", user_id: "stranger" },
].map((m) => ({
  ...m,
  role_id: "admin",
  orgs: ORGS.find((o) => o.id === m.org_id),
  users: USERS.find((u) => u.id === m.user_id),
}));
const TABLES: Record<string, Record<string, unknown>[]> = {
  orgs: ORGS, users: USERS, org_members: MEMBERS, roles: [{ id: "admin", key: "admin" }], allocations: [],
};

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({ getPrincipal: async () => state.principal }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: async () => ({ from: (table: string) => query(TABLES[table]) }),
}));

/** The few Supabase query methods these routes use, run against the rows above. */
function query(rows: Record<string, unknown>[]) {
  const result = () => ({ data: rows, count: rows.length, error: null });
  const builder = {
    select: () => builder,
    order: () => builder,
    eq: (key: string, value: unknown) => query(rows.filter((r) => r[key] === value)),
    in: (key: string, values: unknown[]) => query(rows.filter((r) => values.includes(r[key]))),
    range: async () => result(),
    single: async () => ({ data: rows[0] ?? null, error: rows[0] ? null : { message: "none" } }),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
  };
  return builder;
}

import { GET as listOrgMembers } from "@/app/api/org-members/route";
import { GET as listOrgs } from "@/app/api/orgs/route";
import { GET as getUser } from "@/app/api/users/[id]/route";

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

const call = async (handler: Handler, path: string, params: Record<string, string> = {}) => {
  const response = await handler(new Request(`http://test/api/${path}`) as NextRequest, { params: Promise.resolve(params) });
  return { status: response.status, text: await response.text() };
};

const signIn = (isInternal: boolean) => {
  state.principal = {
    id: "me",
    roles: ["admin"],
    isInternal,
    modulePermissions: { user_management: { can_view: true } },
    orgMemberships: [{ org_id: "mine", role: { key: "admin" } }],
  };
};

describe("an outside admin", () => {
  beforeEach(() => signIn(false));

  it.each(["orgs?includeAdmins=true", "orgs?includeMembers=true&includeAdmins=true", "orgs?includeAdmins=true&export_as=csv"])(
    "gets only their own organizations from %s",
    async (path) => {
      const { status, text } = await call(listOrgs, path);
      expect(status).toBe(200);
      expect(text).toContain("me@mine.example");
      expect(text).not.toMatch(/Other Fund|stranger/);
    },
  );

  it.each(["org-members", "org-members?org_id=other", "org-members?user_id=stranger"])(
    "gets no strangers from %s",
    async (path) => {
      const { status, text } = await call(listOrgMembers, path);
      expect(status).toBe(200);
      expect(text).not.toMatch(/Other Fund|stranger/);
    },
  );

  it("cannot open a stranger, or tell whether an id exists", async () => {
    const stranger = await call(getUser, "users/stranger", { id: "stranger" });
    const unknown = await call(getUser, "users/nobody", { id: "nobody" });
    expect(stranger.status).toBe(403);
    expect(unknown).toEqual(stranger);
  });

  it("can open a colleague, without the colleague's other organizations", async () => {
    const { status, text } = await call(getUser, "users/colleague", { id: "colleague" });
    expect(status).toBe(200);
    expect(text).toContain("colleague@mine.example");
    expect(text).not.toContain("Other Fund");
  });

  it("can open their own profile", async () => {
    expect((await call(getUser, "users/me", { id: "me" })).status).toBe(200);
  });
});

describe("staff", () => {
  beforeEach(() => signIn(true));

  it("still see everyone", async () => {
    expect((await call(listOrgs, "orgs?includeAdmins=true")).text).toContain("stranger@other.example");
    expect((await call(listOrgMembers, "org-members")).text).toContain("stranger@other.example");
    expect((await call(getUser, "users/stranger", { id: "stranger" })).status).toBe(200);
  });
});
