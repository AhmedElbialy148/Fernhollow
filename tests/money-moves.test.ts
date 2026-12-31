import type { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** Money that moves between allocations, or is settled, must be counted once. */

type Row = Record<string, unknown>;
const tables = vi.hoisted(() => ({ current: {} as Record<string, Record<string, unknown>[]> }));

vi.mock("@/shared/api/bootstrap", () => ({}));
vi.mock("@/shared/api/config", async (original) => ({
  ...(await original<object>()),
  getAuthAdapter: () => ({
    getPrincipal: async () => {
      const all = { can_view: true, can_create: true, can_edit: true, can_delete: true };
      return { id: "me", roles: ["admin"], isInternal: true, modulePermissions: { investors: all, project_board: all }, orgMemberships: [] };
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(),
  createAdminClient: async () => ({ from: (table: string) => query((tables.current[table] ??= [])) }),
}));

/** The few Supabase query methods these routes use, reading and writing the rows above. */
function query(table: Row[], matches = (_: Row) => true, write?: Row): any {
  const run = () => {
    const rows = table.filter(matches);
    if (write) rows.forEach((row) => Object.assign(row, write));
    return { data: rows, error: null };
  };
  const where = (test: (row: Row) => boolean) => query(table, (row) => matches(row) && test(row), write);
  return {
    select: () => query(table, matches, write),
    order: () => query(table, matches, write),
    ilike: () => query(table, matches, write),
    eq: (key: string, value: unknown) => where((row) => row[key] === value),
    neq: (key: string, value: unknown) => where((row) => row[key] !== value),
    in: (key: string, values: unknown[]) => where((row) => values.includes(row[key])),
    update: (values: Row) => query(table, matches, values),
    insert: (values: Row | Row[]) => {
      const added = [values].flat().map((row, i) => ({ id: `new-${table.length + i}`, ...row }));
      table.push(...added);
      return query(table, (row) => added.includes(row as (typeof added)[number]));
    },
    single: async () => {
      const { data } = run();
      return { data: data[0] ? { ...data[0] } : null, error: data[0] ? null : { message: "none" } };
    },
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(run()).then(resolve),
  };
}

import { POST as rebase } from "@/app/api/allocations/[id]/rebase/route";
import { POST as reallocate } from "@/app/api/allocations/[id]/reallocate/route";
import { buildAllocationUpdateData } from "@/app/api/allocations/route";
import { POST as closeProject } from "@/app/api/projects/[id]/close/route";
import { mapProjectsVariables } from "@/app/api/projects/route";
import { POST as createTransaction } from "@/app/api/transactions/route";
import { rawToExpirationRow, type RawAllocationForFacets } from "@/lib/allocations-facets-report";
import { allocationsMaturingInRange } from "@/lib/calculations";
import { computeAllocationDistribution } from "@/lib/monthly-distributions";

const post = (handler: any, id: string, body: object = {}): Promise<Response> =>
  handler(new Request("http://test", { method: "POST", body: JSON.stringify(body) }) as NextRequest, { params: Promise.resolve({ id }) });

const today = new Date().toISOString().slice(0, 10);
const note = (overrides: Row = {}): Row => ({
  id: "a", investor_org_id: "investor", project_id: "p", company_id: null, allocation_amount: 100_000, accrual_basis_amount: null,
  interest_rate_percentage: 12, investment_type: "compounded interest", investment_date: "2025-01-01", note_maturity_date: null,
  status: "active", inactive_date: null, payment_term: "at maturity", investment_method: "cash", transactions: [], ...overrides,
});
const find = (id: string) => tables.current.allocations.find((row) => row.id === id)!;

beforeEach(() => {
  tables.current = { allocations: [note()], projects: [{ id: "p", company_id: null }, { id: "q", company_id: null }] };
});

describe("moving money", () => {
  it("leaves nothing behind when interest is capitalized", async () => {
    expect((await post(rebase, "a")).status).toBe(200);
    expect(find("a")).toMatchObject({ status: "inactive", allocation_amount: 0, accrual_basis_amount: null });
    const total = tables.current.allocations.reduce((sum, row) => sum + Number(row.allocation_amount), 0);
    expect(total).toBeCloseTo(112_000, 2);
  });

  it("capitalizes only the interest that was not paid out", async () => {
    Object.assign(find("a"), { transactions: [{ amount: 5_000 }] });
    expect((await post(rebase, "a")).status).toBe(200);
    expect(tables.current.allocations.find((row) => row.source_allocation_id === "a")?.allocation_amount).toBeCloseTo(107_000, 2);
  });

  it("changes nothing when payments exceed the interest to capitalize", async () => {
    Object.assign(find("a"), { transactions: [{ amount: 15_000 }] });
    expect((await post(rebase, "a")).status).toBe(409);
    expect(tables.current.allocations).toHaveLength(1);
    expect(find("a")).toMatchObject({ status: "active", allocation_amount: 100_000 });
  });

  it("counts 31 December in a finished year of an annual note", () => {
    const annual = note({ investment_type: "annual interest", payment_term: "annually" });
    expect(computeAllocationDistribution(annual as never, new Date("2026-03-01T00:00:00Z")).paidToDate).toBeCloseTo(12_000, 2);
  });

  it("leaves nothing accruing when a whole position moves", async () => {
    Object.assign(find("a"), { accrual_basis_amount: 100_000 });
    expect((await post(reallocate, "a", { destinations: [{ project_id: "q", principal: 100_000, interest: 0 }] })).status).toBe(200);
    expect(find("a")).toMatchObject({ allocation_amount: 0, accrual_basis_amount: null });
  });

  it("does not start charging interest on interest when part of a position moves", async () => {
    Object.assign(find("a"), { allocation_amount: 110_000, accrual_basis_amount: 100_000 });
    await post(reallocate, "a", { destinations: [{ project_id: "q", principal: 5_000, interest: 0 }] });
    expect(find("a")).toMatchObject({ allocation_amount: 105_000, accrual_basis_amount: 100_000 });
  });

  it("closes a project without touching notes settled earlier", async () => {
    tables.current.allocations.push(note({ id: "settled", status: "inactive", inactive_date: "2025-06-30" }));
    expect((await post(closeProject, "p")).status).toBe(200);
    expect(find("a")).toMatchObject({ status: "inactive", inactive_date: today });
    expect(find("settled").inactive_date).toBe("2025-06-30");
  });

  it("still counts payments on an emptied note as paid", () => {
    const emptied = note({ allocation_amount: 0, transactions: [{ amount: 500, transfer_date: "2025-03-01" }] });
    expect(computeAllocationDistribution(emptied as never)).toMatchObject({ paidToDate: 500, accruedInterest: 0, amountDue: 0 });
  });
});

describe("editing an allocation", () => {
  it("moves the accrual basis with the amount, and only then", () => {
    const existing = { status: "active", allocation_amount: "110000.00", accrual_basis_amount: "100000.00" };
    expect(buildAllocationUpdateData({ allocation_amount: 120_000 }, existing).accrual_basis_amount).toBe(110_000);
    expect(buildAllocationUpdateData({ status: "active" }, existing)).not.toHaveProperty("accrual_basis_amount");
    expect(buildAllocationUpdateData({ allocation_amount: 5 }, { ...existing, accrual_basis_amount: null })).not.toHaveProperty("accrual_basis_amount");
  });
});

it.each(["abc", 0, -5])("rejects a payment of %s", async (amount) => {
  const response = await post(createTransaction, "", { allocation_id: "a", to_org_id: "investor", amount });
  expect(response.status).toBe(400);
});

it("does not count interest already paid as still owed on a project", () => {
  const paid = note({ status: "inactive", inactive_date: "2026-01-01", transactions: [{ amount: 12_000, transfer_date: "2026-01-01" }] });
  const [project] = mapProjectsVariables([{ after_repair_value: 300_000, mortgage_amount: 50_000, allocations: [paid] }]);
  expect(project.equity).toBeCloseTo(150_000, 2);
});

it("lists the notes that mature in a period, by the investor's date when they have none", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
  const found = allocationsMaturingInRange(
    [
      { id: "investor-date", status: "active", investor_org: { note_expiration_date: "2027-01-05" } },
      { id: "first-day", status: "active", note_maturity_date: "2027-01-01" },
      { id: "settled", status: "inactive", note_maturity_date: "2027-01-02" },
      { id: "later", status: "active", note_maturity_date: "2027-02-01", investor_org: { note_expiration_date: "2027-01-05" } },
    ],
    day("2027-01-01"),
    day("2027-01-15"),
  );
  expect(found.map((f) => f.allocation.id)).toEqual(["first-day", "investor-date"]);
});

it("shows the investor's first admin as the contact in reports", () => {
  const row = (org_members: object[]) =>
    rawToExpirationRow({ id: "a", investor_org: { name: "Alder Trust", org_members } } as RawAllocationForFacets, new Date()).email;
  const member = (email: string, created_at: string, key = "admin") => ({ created_at, role: { key }, user: { email } });
  expect(row([member("second@a.example", "2025-02-01"), member("viewer@a.example", "2024-01-01", "viewer"), member("first@a.example", "2025-01-01")])).toBe("first@a.example");
  expect(row([])).toBe("Alder Trust");
});
