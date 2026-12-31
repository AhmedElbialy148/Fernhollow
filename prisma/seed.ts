/**
 * Fictional demo data: every person, company and address here is invented.
 *
 *   npm run db:seed            # fills an empty database
 *   npm run db:seed -- --reset # replaces existing demo data
 *
 * Deterministic apart from today's date: all dates are relative to it, so upcoming note
 * expirations and open distributions always look current. Re-run with --reset to refresh.
 */
import { createClient } from "@supabase/supabase-js";
import { config } from "dotenv";
import { randomBytes } from "crypto";
import { Client } from "pg";
import { INTERNAL_ORG_ID, SEED_ADMIN_USER_ID } from "../lib/constants";
import { DEMO_INVESTOR_ORG_ID, DEMO_PERSONAS } from "../lib/demo";

config({ path: ".env.local", quiet: true });
config({ path: ".env", quiet: true });

const INTERNAL_ORG_NAME = "Fernhollow Property Group";

/** Fixed ids so links to demo records survive a reseed. */
const id = (kind: number, n: number) =>
  `019c0000-00${kind.toString(16).padStart(2, "0")}-7000-8000-${n.toString(16).padStart(12, "0")}`;
const KIND = { company: 1, title: 2, status: 3, org: 4, user: 5, project: 6, allocation: 7, transaction: 8 };

// ─── Deterministic helpers ──────────────────────────────────────────────────

/** mulberry32: small seeded PRNG, so every run produces the same portfolio. */
function createRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = createRandom(20260101);
const between = (min: number, max: number) => min + random() * (max - min);
const roundTo = (value: number, step: number) => Math.round(value / step) * step;
const pick = <T>(items: readonly T[], i: number): T => items[i % items.length]!;

const now = new Date();
/** Calendar date `days` from today, as YYYY-MM-DD. */
function day(days: number): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + days))
    .toISOString()
    .slice(0, 10);
}

// ─── Source lists ───────────────────────────────────────────────────────────

const COMPANIES = ["Fernhollow Holdings LLC", "Alder Creek Homes LLC", "Stonebridge Rentals LLC"];
const TITLE_COMPANIES = ["Beacon Title Services", "Harborline Title", "Summit Escrow & Title"];

const STATUSES = [
  { name: "Pending Purchases", bg: "#ffedd5", text: "#9a3412", inArv: false },
  { name: "Active Construction", bg: "#dbeafe", text: "#1e40af", inArv: true },
  { name: "For Sale", bg: "#fef9c3", text: "#854d0e", inArv: true },
  { name: "Rental Properties", bg: "#f3e8ff", text: "#6b21a8", inArv: true },
  { name: "Closed Properties", bg: "#dcfce7", text: "#166534", inArv: false },
];
const [PENDING, CONSTRUCTION, FOR_SALE, RENTAL, CLOSED] = [0, 1, 2, 3, 4] as const;

const LENDERS = ["Northfield Community Bank", "Cedar Point Lending", "Lakeview Mortgage Co", "Ironwood Capital Bank"];
const REALTORS = ["Maplewood Realty", "Bright Harbor Homes", "Oak & Elm Real Estate"];
const CONTRACTORS = ["Granite Peak Builders", "Riverbend Construction", "True North Renovations", "Copperline Electric"];

/** Investing entity and the person behind it. The first is the demo investor persona. */
const INVESTORS = [
  ["Ellis Holdings LLC", "Jordan Ellis"],
  ["Brightwater Family Trust", "Morgan Hale"],
  ["Quillon Ventures LLC", "Avery Quillon"],
  ["Tamsin Okoro", "Tamsin Okoro"],
  ["Larkfield Partners LP", "Rowan Larkfield"],
  ["Vantage Pine LLC", "Casey Dunmore"],
  ["Hollis & Wren Trust", "Hollis Wren"],
  ["Emberly Capital LLC", "Quinn Emberly"],
  ["Soren Castellan IRA", "Soren Castellan"],
  ["Bluefinch Investments LLC", "Reese Alcott"],
  ["Marisol Tennant", "Marisol Tennant"],
  ["Kestrel Ridge LLC", "Devon Kestrel"],
  ["Pemberly Family Trust", "Sage Pemberly"],
  ["Oakhurst Equity LLC", "Emerson Vale"],
] as const;

const STREETS = [
  "Alder Creek Rd", "Juniper Hollow Ln", "Marlowe Ave", "Fox Run Dr", "Willow Bend Ct", "Harvest Moon Way",
  "Pinecrest Blvd", "Silver Birch St", "Old Mill Rd", "Cobblestone Ln", "Meadowlark Dr", "Sycamore Pl",
];
const CITIES = ["Ashford - OH - 44000", "Brookhaven - OH - 44001", "Millbrook - OH - 44002", "Eastvale - OH - 44003"];

/** One entry per project, so each board column has a believable number of cards. */
const PROJECT_STATUSES = [
  ...Array(3).fill(PENDING), ...Array(8).fill(CONSTRUCTION), ...Array(5).fill(FOR_SALE),
  ...Array(5).fill(RENTAL), ...Array(5).fill(CLOSED),
] as number[];

// ─── Rows ───────────────────────────────────────────────────────────────────

type Row = Record<string, unknown>;

const lenderId = (i: number) => id(KIND.org, 100 + (i % LENDERS.length));
const realtorId = (i: number) => id(KIND.org, 200 + (i % REALTORS.length));
const contractorId = (i: number) => id(KIND.org, 300 + (i % CONTRACTORS.length));
const investorId = (i: number) => id(KIND.org, 400 + (i % INVESTORS.length));

function buildProjects(): Row[] {
  const positionInColumn = new Map<number, number>();
  return PROJECT_STATUSES.map((status, i) => {
    const arv = roundTo(between(280_000, 920_000), 5_000);
    const purchased = status === PENDING ? 20 + i * 9 : -Math.round(between(120, 700));
    const position = positionInColumn.get(status) ?? 0;
    positionInColumn.set(status, position + 1);
    const mortgage = status === PENDING ? 0 : roundTo(arv * between(0.35, 0.55), 1_000);
    return {
      id: id(KIND.project, i + 1),
      address: `${1100 + i * 137} ${pick(STREETS, i)} - ${pick(CITIES, i)}`,
      company_id: id(KIND.company, (i % COMPANIES.length) + 1),
      project_status_id: id(KIND.status, status + 1),
      title_company_id: id(KIND.title, (i % TITLE_COMPANIES.length) + 1),
      lender_org_id: mortgage ? lenderId(i) : null,
      realtor_org_id: status === FOR_SALE || status === CLOSED ? realtorId(i) : null,
      contractor_org_id: status === PENDING ? null : contractorId(i),
      purchase_price: roundTo(arv * between(0.5, 0.62), 1_000),
      rehab_budget: roundTo(arv * between(0.08, 0.18), 500),
      after_repair_value: arv,
      mortgage_amount: mortgage,
      monthly_mortgage_payment: mortgage ? roundTo(mortgage * 0.0068, 1) : null,
      purchase_closing_date: day(purchased),
      sale_date: status === CLOSED ? day(-20 - (i % 5) * 25) : null,
      // The last closed project never ran the closeout flow, which the board should flag.
      closing_date: status === CLOSED && i < PROJECT_STATUSES.length - 1 ? day(-18 - (i % 5) * 25) : null,
      manual_sorting: position,
      color_bg: "transparent",
      created_at: `${day(Math.min(purchased, 0) - 10)}T12:00:00Z`,
    };
  });
}

const TERMS = ["monthly", "monthly", "annually", "at maturity"] as const;
const RATES = [8, 10, 12, 15] as const;

function buildAllocations(projects: Row[]): { allocations: Row[]; transactions: Row[] } {
  const allocations: Row[] = [];
  const transactions: Row[] = [];

  projects.forEach((project, p) => {
    const status = PROJECT_STATUSES[p]!;
    if (status === PENDING) return;
    const settled = project.closing_date != null;
    const count = 1 + (p % 3);

    for (let k = 0; k < count; k++) {
      const n = allocations.length + 1;
      const amount = roundTo(between(25_000, 90_000), 5_000);
      const purchasedDaysAgo = Math.round((now.getTime() - Date.parse(String(project.purchase_closing_date))) / 86_400_000);
      const startedDaysAgo = Math.max(45, purchasedDaysAgo - k * 21);
      const term = pick(TERMS, n);
      const compounded = n % 9 === 0;
      const profitSplit = n % 13 === 0;
      const monthlyRate = !compounded && !profitSplit && n % 7 === 0;
      const reallocated = n % 11 === 0;

      allocations.push({
        id: id(KIND.allocation, n),
        project_id: project.id,
        company_id: project.company_id,
        investor_org_id: investorId(p * 2 + k * 5),
        created_by_user_id: SEED_ADMIN_USER_ID,
        allocation_amount: reallocated ? amount + 3_500 : amount,
        accrual_basis_amount: reallocated ? amount : null,
        interest_rate_percentage: profitSplit ? 0 : monthlyRate ? 1 : pick(RATES, n),
        investment_type: profitSplit ? "profit split" : compounded ? "compounded interest" : monthlyRate ? "monthly interest" : "annual interest",
        profit_split_percentage: profitSplit ? 25 : null,
        investment_method: pick(["cash", "IRA", "trust"], n),
        payment_term: term,
        investment_date: day(-startedDaysAgo),
        // A handful mature within two weeks, to populate the dashboard's risk panel.
        note_maturity_date: settled ? null : n % 6 === 0 ? day(3 + (n % 10)) : n % 4 === 0 ? day(60 + n * 6) : null,
        status: settled ? "inactive" : "active",
        inactive_date: settled ? project.closing_date : null,
        created_at: `${day(-startedDaysAgo)}T15:00:00Z`,
      });

      // Manual payments ahead of schedule, which the engine absorbs as advances.
      if (!settled && n % 3 === 0) {
        transactions.push({
          id: id(KIND.transaction, transactions.length + 1),
          allocation_id: id(KIND.allocation, n),
          to_org_id: investorId(p * 2 + k * 5),
          amount: roundTo(amount * 0.015, 50),
          transfer_date: day(-12 - (n % 20)),
        });
      }
    }
  });
  return { allocations, transactions };
}

function buildOrgs(): Row[] {
  if (investorId(0) !== DEMO_INVESTOR_ORG_ID) throw new Error("Update DEMO_INVESTOR_ORG_ID in lib/demo.ts");
  const partner = (names: string[], base: number, type: string) =>
    names.map((name, i) => ({ id: id(KIND.org, base + i), name, org_types: `{${type}}`, color_bg: "transparent" }));
  return [
    { id: INTERNAL_ORG_ID, name: INTERNAL_ORG_NAME, org_types: "{internal}" },
    ...partner(LENDERS, 100, "lender"),
    ...partner(REALTORS, 200, "realtor"),
    ...partner(CONTRACTORS, 300, "contractor"),
    ...INVESTORS.map(([name], i) => ({
      id: id(KIND.org, 400 + i),
      name,
      org_types: "{investor}",
      investment_date: day(-500 + i * 25),
      note_expiration_date: day(8 + i * 38),
    })),
  ];
}

// ─── Writing ────────────────────────────────────────────────────────────────

async function insert(db: Client, table: string, rows: Row[]) {
  if (rows.length === 0) return;
  // Union of keys: rows of one table may omit optional columns.
  const columns = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  const values: unknown[] = [];
  const tuples = rows.map((row) => {
    const cells = columns.map((c) => (values.push(row[c] ?? null), `$${values.length}`));
    return `(${cells.join(", ")})`;
  });
  await db.query(`INSERT INTO ${table} (${columns.join(", ")}) VALUES ${tuples.join(", ")}`, values);
  console.log(`${table}: ${rows.length}`);
}

/** Refuses to touch a database holding anything other than this seed's own data. */
async function prepareDatabase(db: Client, reset: boolean) {
  const { rows: orgs } = await db.query<{ id: string; name: string }>("SELECT id, name FROM orgs");
  if (orgs.length === 0) return;

  const ownsData = orgs.some((o) => o.id === INTERNAL_ORG_ID && o.name === INTERNAL_ORG_NAME);
  if (!ownsData) throw new Error("This database contains data the seed did not create. Refusing to continue.");
  if (!reset) throw new Error("Already seeded. Use `npm run db:seed -- --reset` to replace the demo data.");

  await db.query(`TRUNCATE transactions, allocations, projects, project_statuses, companies, title_companies,
    org_members, orgs, audit_events, tokens, users, rate_limits`);
}

type Account = { id: string; email: string; name: string };

/** Creates the sign-in accounts, or resets them if they already exist. */
async function ensureAuthUsers(accounts: Account[]) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");

  const { auth } = createClient(url, key, { auth: { persistSession: false } });
  // Without SEED_USER_PASSWORD the accounts are reachable only through the demo buttons.
  const password = process.env.SEED_USER_PASSWORD || randomBytes(24).toString("base64url");

  for (const { id: uid, email, name } of accounts) {
    const attributes = { email, password, email_confirm: true, user_metadata: { name } };
    const { data } = await auth.admin.getUserById(uid);
    const { error } = data?.user
      ? await auth.admin.updateUserById(uid, attributes)
      : await auth.admin.createUser({ id: uid, ...attributes });
    if (error) throw error;
  }
}

async function main() {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Set DIRECT_URL (or DATABASE_URL) in .env.local");

  const db = new Client({ connectionString });
  await db.connect();
  try {
    await db.query("BEGIN");
    await prepareDatabase(db, process.argv.includes("--reset"));

    const roles = new Map<string, string>(
      (await db.query<{ key: string; id: string }>("SELECT key, id FROM roles")).rows.map((r) => [r.key, r.id]),
    );
    const investorPersona: Account = { id: id(KIND.user, 50), email: DEMO_PERSONAS.investor.email, name: "Jamie Ellis" };
    const adminPersona: Account = { id: SEED_ADMIN_USER_ID, email: DEMO_PERSONAS.admin.email, name: "Alex Fernhollow" };
    const staff = [
      { name: "Priya Lindqvist", role: "management" },
      { name: "Theo Marchetti", role: "project_manager" },
      { name: "Noor Ashdown", role: "marketing" },
    ].map((s, i) => ({ ...s, id: id(KIND.user, 10 + i), email: `${s.name.split(" ")[0]!.toLowerCase()}@fernhollow.example` }));
    const contacts = INVESTORS.map(([, name], i) => ({
      id: id(KIND.user, 100 + i),
      name,
      email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`,
      phone: `555010${String(i).padStart(4, "0")}`,
    }));

    await insert(db, "companies", COMPANIES.map((name, i) => ({ id: id(KIND.company, i + 1), name, color_bg: "transparent" })));
    await insert(db, "title_companies", TITLE_COMPANIES.map((name, i) => ({ id: id(KIND.title, i + 1), name, color_bg: "transparent" })));
    await insert(db, "project_statuses", STATUSES.map((s, i) => ({
      id: id(KIND.status, i + 1), name: s.name, color_bg: s.bg, color_text: s.text,
      sort_order: i, is_default: i === CONSTRUCTION, include_in_arv: s.inArv,
    })));
    await insert(db, "orgs", buildOrgs());
    await insert(db, "users", [
      adminPersona,
      investorPersona,
      ...staff.map(({ id: uid, name, email }) => ({ id: uid, name, email })),
      ...contacts,
    ]);
    await insert(db, "org_members", [
      { org_id: INTERNAL_ORG_ID, user_id: adminPersona.id, role_id: roles.get("admin") },
      ...staff.map((s) => ({ org_id: INTERNAL_ORG_ID, user_id: s.id, role_id: roles.get(s.role) })),
      // The app shows an investor's admin member as its contact person.
      ...contacts.map((c, i) => ({ org_id: investorId(i), user_id: c.id, role_id: roles.get("admin") })),
      { org_id: investorId(0), user_id: investorPersona.id, role_id: roles.get("user") },
    ]);

    const projects = buildProjects();
    const { allocations, transactions } = buildAllocations(projects);
    await insert(db, "projects", projects);
    await insert(db, "allocations", allocations);
    await insert(db, "transactions", transactions);

    await ensureAuthUsers([adminPersona, investorPersona]);
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
