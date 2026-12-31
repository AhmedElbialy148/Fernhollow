import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  principal: null as Record<string, unknown> | null,
  from: vi.fn(),
  rpc: vi.fn(),
}));

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({ getPrincipal: async () => state.principal }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: async () => ({ from: state.from, rpc: state.rpc }),
}));

import { GET as getProject } from "@/app/api/projects/[id]/route";
import { GET as listProjects } from "@/app/api/projects/route";
import { GET as listBoard } from "@/app/api/projects/with-facets/route";

const OWN = "019c0000-0000-7000-8000-00000000000a";
const OTHER = "019c0000-0000-7000-8000-00000000000b";
const LENDER = "019c0000-0000-7000-8000-00000000000c";

const allocation = (investor_org_id: string, allocation_amount: number) => ({
  id: `alloc-${investor_org_id}`,
  investor_org_id,
  allocation_amount,
  interest_rate_percentage: 0,
  transactions: [{ id: `tx-${investor_org_id}` }],
});

const sharedProject = () => ({
  id: "p1",
  lender_org_id: LENDER,
  realtor_org_id: null,
  contractor_org_id: null,
  after_repair_value: 1000,
  allocations: [allocation(OWN, 100), allocation(OTHER, 250)],
});

function signIn(orgIds: string[], isInternal = false) {
  state.principal = {
    id: "u1",
    roles: [],
    isInternal,
    modulePermissions: {},
    orgMemberships: orgIds.map((org_id) => ({ org_id, org: { name: org_id } })),
  };
}

/** Every chained call returns the same query, which resolves to `result`. Calls are recorded. */
function fakeQuery(result: object) {
  const calls: [string, ...unknown[]][] = [];
  const query: object = new Proxy(
    {},
    {
      get: (_target, method: string) =>
        method === "then"
          ? (resolve: (value: object) => void) => resolve(result)
          : (...args: unknown[]) => {
              calls.push([method, ...args]);
              return query;
            },
    },
  );
  return { query, calls };
}

/** `projectQueries` collects the calls made on each `projects` query, in order. */
function useDatabase(single = false) {
  const projectQueries: [string, ...unknown[]][][] = [];
  state.from.mockImplementation((table: string) => {
    if (table !== "projects") return fakeQuery({ data: [{ project_id: "p1" }], error: null }).query;
    const data = single ? sharedProject() : [sharedProject()];
    const { query, calls } = fakeQuery({ data, count: 1, error: null });
    projectQueries.push(calls);
    return query;
  });
  return projectQueries;
}

const list = async (search = "") =>
  (await listProjects(new NextRequest(`http://test/api/projects${search}`), { params: Promise.resolve({}) })).json();
const detail = async () =>
  (
    await getProject(new NextRequest("http://test/api/projects/p1"), { params: Promise.resolve({ id: "p1" }) })
  ).json();

beforeEach(() => vi.clearAllMocks());

describe.each([
  ["list", async () => (useDatabase(), (await list()).data[0])],
  ["detail", async () => (useDatabase(true), detail())],
])("allocations in the project %s", (_name, load) => {
  it("shows an investor only their own", async () => {
    signIn([OWN]);
    const project = await load();

    expect(JSON.stringify(project)).not.toContain(OTHER);
    expect(project.allocations).toHaveLength(1);
    expect(project.investor_capital).toBe(100);
  });

  it.each([
    ["internal staff", ["staff"], true],
    ["the project's lender", [LENDER], false],
  ])("shows %s all of them", async (_who, orgIds, isInternal) => {
    signIn(orgIds, isInternal);
    const project = await load();

    expect(project.allocations).toHaveLength(2);
    expect(project.investor_capital).toBe(350);
  });
});

describe("filtering the project list by investor", () => {
  const partnerOnly = ["or", `lender_org_id.in.(${OWN}),realtor_org_id.in.(${OWN}),contractor_org_id.in.(${OWN})`];

  it("does not reveal to an investor where another investor has invested", async () => {
    signIn([OWN]);
    const queries = useDatabase();
    await list(`?investor_org_id=${OTHER}`);

    const main = queries.find((calls) => calls.some(([method]) => method === "range"));
    expect(main).toContainEqual(partnerOnly);
  });

  it("leaves the caller's own organization unrestricted", async () => {
    signIn([OWN]);
    const queries = useDatabase();
    await list(`?investor_org_id=${OWN}`);

    const main = queries.find((calls) => calls.some(([method]) => method === "range"));
    expect(main).not.toContainEqual(partnerOnly);
  });
});

describe("project board", () => {
  it("shows nothing to a user with no organization", async () => {
    signIn([]);
    state.rpc.mockResolvedValue({ data: { data: [], total: 0, uniqueValues: {} }, error: null });
    useDatabase();
    await listBoard(new NextRequest("http://test/api/projects/with-facets"), { params: Promise.resolve({}) });

    // The SQL function reads null as "no restriction".
    expect(state.rpc).toHaveBeenCalledWith(
      "get_projects_with_facets",
      expect.objectContaining({ p_is_internal: false, p_user_org_ids: [] }),
    );
  });
});
