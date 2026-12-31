import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** A step that fails must not leave half an account, and an import must not start from unusable files. */

const state = vi.hoisted(() => ({
  log: [] as string[],
  failInsert: "",
  authError: null as null | { message: string },
  memberRows: [{ user_id: "u" }] as object[],
  rpcArgs: {} as Record<string, unknown>,
}));

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({
    getPrincipal: async () => {
      const all = { can_view: true, can_create: true, can_edit: true, can_delete: true };
      return { id: "me", roles: ["admin"], isInternal: true, modulePermissions: { user_management: all, monthly_distributions: all }, orgMemberships: [] };
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => {
  const from = (table: string) => {
    let action = "select";
    const query: any = {
      select: () => query,
      eq: () => query,
      in: () => query,
      insert: (row: { email?: string }) => {
        action = "insert";
        state.log.push(`insert ${table}${row.email ? ` ${row.email}` : ""}`);
        return query;
      },
      update: () => ((action = "update"), state.log.push(`update ${table}`), query),
      delete: () => ((action = "delete"), state.log.push(`delete ${table}`), query),
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: { id: table === "users" ? "u" : `${table}-1`, email: "old@example.com" }, error: null }),
      then: (resolve: (value: unknown) => unknown) =>
        Promise.resolve({
          data: table === "org_members" ? state.memberRows : [],
          error: action === "insert" && state.failInsert === table ? { message: "refused" } : null,
        }).then(resolve),
    };
    return query;
  };
  const admin = {
    createUser: async ({ email }: { email: string }) => (state.log.push(`create login ${email}`), { data: { user: { id: "u" } }, error: null }),
    deleteUser: async () => (state.log.push("delete login"), { error: null }),
    updateUserById: async () => (state.log.push("update login"), { error: state.authError }),
  };
  const rpc = async (_name: string, args: Record<string, unknown>) => ((state.rpcArgs = args), { data: { data: [], total: 0 }, error: null });
  return { createClient: vi.fn(), createAdminClient: async () => ({ from, rpc, auth: { admin } }) };
});

import { GET as getDistributions } from "@/app/api/allocations/distributions/route";
import { POST as createOrg } from "@/app/api/orgs/route";
import { PUT as updateUser } from "@/app/api/users/[id]/route";
import { findCsvBundleProblem } from "@/lib/csv-import/analyze";
import { parseIsoDate, parseLooseDate } from "@/lib/csv-import/dates-money";
import { createUserWithOrgMembership, escapeCsvCell } from "@/lib/utils-server";

const send = (handler: any, body: object): Promise<Response> =>
  handler(new Request("http://test", { method: "POST", body: JSON.stringify(body) }) as NextRequest, { params: Promise.resolve({ id: "u" }) });
const account = { email: " Jordan@Example.com ", password: "x", role_id: "r", org_id: "o" };

beforeEach(() => {
  Object.assign(state, { log: [], failInsert: "", authError: null, memberRows: [{ user_id: "u" }], rpcArgs: {} });
});

describe("creating an account", () => {
  it("stores the email the way the password reset looks it up", async () => {
    await createUserWithOrgMembership(account);
    expect(state.log).toContain("create login jordan@example.com");
    expect(state.log).toContain("insert users jordan@example.com");
  });

  it("removes the login again when the membership cannot be saved", async () => {
    state.failInsert = "org_members";
    expect((await createUserWithOrgMembership(account)).ok).toBe(false);
    expect(state.log.slice(-2)).toEqual(["delete users", "delete login"]);
  });

  it("removes the organization when its admin cannot be created", async () => {
    state.failInsert = "users";
    const response = await send(createOrg, { name: "Alder", org_types: ["investor"], adminName: "A", adminEmail: "a@example.com" });
    expect(response.status).toBe(400);
    expect(state.log.at(-1)).toBe("delete orgs");
  });
});

describe("editing a user", () => {
  it("leaves the profile alone when the login refuses the new email", async () => {
    state.authError = { message: "taken" };
    expect((await send(updateUser, { email: "new@example.com" })).status).toBe(500);
    expect(state.log).toEqual(["update login"]);
  });

  it("reports a role change that matched no membership", async () => {
    state.memberRows = [];
    expect((await send(updateUser, { role_id: "r" })).status).toBe(404);
  });
});

it("keeps a filter value that contains a comma whole", async () => {
  const query = "property=12%20Oak%20St%2C%20Tampa&property=9%20Elm%20St&company_names=Alder%2C%20LLC";
  await getDistributions(new Request(`http://test/?${query}`) as NextRequest, { params: Promise.resolve({}) } as never);
  expect(state.rpcArgs).toMatchObject({ p_property_items: ["12 Oak St, Tampa", "9 Elm St"], p_company_names: ["Alder, LLC"], p_type_items: null });
});

describe("CSV import", () => {
  const usable = {
    jobBoardCsv: "Name,Owner,Section/Column\n12 Oak St,Alder,For Sale",
    investingEntitiesCsv: "Investing Entity,Email\nBirch Trust,b@example.com",
    positionsCsv: "Investment,Investing Entity,Committed\n12 Oak St / Alder,Birch Trust,1000",
    activeInvestmentsCsv: "Investment\n12 Oak St / Alder",
    contactsCsv: "Email\nb@example.com",
  };

  it("accepts usable files and refuses each unusable one", () => {
    expect(findCsvBundleProblem(usable)).toBeNull();
    for (const key of ["jobBoardCsv", "investingEntitiesCsv", "positionsCsv"]) {
      expect(findCsvBundleProblem({ ...usable, [key]: "wrong,file\n1,2" }), key).not.toBeNull();
    }
  });

  it.each(["UTC", "Europe/Berlin", "America/Los_Angeles"])("reads the same day in %s", (zone) => {
    vi.stubEnv("TZ", zone);
    expect(parseIsoDate("9/12/2025")).toBe("2025-09-12");
    expect(parseIsoDate("2025-09-12")).toBe("2025-09-12");
    expect(parseLooseDate("Sep 12, 2025")).toBe("2025-09-12");
    expect(parseLooseDate("sold 9/12/25 cash")).toBe("2025-09-12");
    vi.unstubAllEnvs();
  });
});

it("does not let exported text run as a spreadsheet formula", () => {
  expect(escapeCsvCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
  expect(escapeCsvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  expect([escapeCsvCell(-5), escapeCsvCell("+1 (555) 010-0100"), escapeCsvCell("Oak St")]).toEqual(["-5", "+1 (555) 010-0100", "Oak St"]);
});
