/**
 * The assistant's change tools, one per write API.
 *
 * These tools never write. Each one looks up the records involved and returns a
 * `ProposedChange`; the user confirms it on a card, and the browser then calls the same API
 * route as the app's own forms, which applies its usual checks. Every name and current value
 * on the card is read from the database, not taken from the model.
 */
import { randomUUID } from "crypto";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";
import {
  AllocationInvestmentMethodEnum,
  AllocationInvestmentTypeEnum,
  AllocationPaymentTermEnum,
  AllocationStatusEnum,
  ModuleKey,
} from "@/lib/constants";
import { formatDateOnly, formatDDMMYYYY, hasModulePermission, type ModulePermissionAction } from "@/lib/utils";
import type { ModulePermissions } from "@/lib/types";
import { callApi, isoDate, recordId, type ApiCall, type ToolArgs } from "./api-call";
import type { ChangeDetail, ProposedChange } from "./types";

import { GET as getProject } from "@/app/api/projects/[id]/route";
import { GET as getAllocation } from "@/app/api/allocations/[id]/route";
import { GET as getInvestors } from "@/app/api/orgs/investors-with-facets/route";
import { GET as getTransaction } from "@/app/api/transactions/[id]/route";
import { GET as getCompany } from "@/app/api/companies/[id]/route";
import { GET as getTitleCompany } from "@/app/api/title-companies/[id]/route";
import { GET as getProjectStatus } from "@/app/api/project-statuses/[id]/route";
import { GET as getOrg } from "@/app/api/orgs/[id]/route";

type Proposal = Omit<ProposedChange, "id" | "isDestructive"> & { isDestructive?: boolean };

interface ChangeTool {
  name: string;
  /** Shown in the chat while the tool runs. */
  label: string;
  description: string;
  /** Hides the tool from users without this permission. The route enforces it regardless. */
  module: ModuleKey;
  action: Exclude<ModulePermissionAction, "can_view">;
  schema: z.ZodObject;
  propose: (args: ToolArgs) => Promise<Proposal>;
}

/** The change cannot be prepared. The message is for the model to pass on. */
class CannotPropose extends Error {}

// ─── Records ────────────────────────────────────────────────────────────────

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const RECORDS = {
  property: (id) => ({ handler: getProject, path: `projects/${id}`, id }),
  investment: (id) => ({ handler: getAllocation, path: `allocations/${id}`, id }),
  payment: (id) => ({ handler: getTransaction, path: `transactions/${id}`, id }),
  company: (id) => ({ handler: getCompany, path: `companies/${id}`, id }),
  "title company": (id) => ({ handler: getTitleCompany, path: `title-companies/${id}`, id }),
  status: (id) => ({ handler: getProjectStatus, path: `project-statuses/${id}`, id }),
  organization: (id) => ({ handler: getOrg, path: `orgs/${id}`, id }),
  // Not `orgs/{id}`, which needs the User Management permission.
  investor: (id) => ({ handler: getInvestors, path: "orgs/investors-with-facets", query: { org_ids: id, limit: 1 } }),
} satisfies Record<string, (id: string) => ApiCall>;

type RecordKind = keyof typeof RECORDS;

async function load(kind: RecordKind, id: string): Promise<Row> {
  const response = await callApi(RECORDS[kind](id));
  const body = response.ok ? await response.json() : null;
  const row = kind === "investor" ? body?.data?.[0] : body;
  if (!row) throw new CannotPropose(`This ${kind} was not found, or the user cannot open it. Search for it again.`);
  return row;
}

const nameOf = (row: Row): string => row.address ?? row.name;

// ─── Fields ─────────────────────────────────────────────────────────────────

type FieldType = "text" | "money" | "percent" | "date" | "flag" | "choice" | RecordKind;

interface Field {
  /** Name in the tool's arguments, the request body and the stored record. */
  key: string;
  label: string;
  type: FieldType;
  schema: z.ZodType;
}

const MAX_MONEY = 9_999_999_999;

const text = (key: string, label: string): Field => ({ key, label, type: "text", schema: z.string().trim().min(1).max(200) });
const money = (key: string, label: string): Field => ({ key, label, type: "money", schema: z.number().min(0).max(MAX_MONEY) });
const percent = (key: string, label: string): Field => ({ key, label, type: "percent", schema: z.number().min(0).max(100) });
const date = (key: string, label: string): Field => ({ key, label, type: "date", schema: isoDate });
const flag = (key: string, label: string): Field => ({ key, label, type: "flag", schema: z.boolean() });
const choice = (key: string, label: string, options: Record<string, string>): Field => ({
  key,
  label,
  type: "choice",
  schema: z.enum(options),
});
const link = (key: string, label: string, kind: RecordKind): Field => ({ key, label, type: kind, schema: recordId(label) });

const PROJECT_FIELDS: Field[] = [
  text("address", "Address"),
  link("company_id", "Company", "company"),
  link("project_status_id", "Status", "status"),
  money("purchase_price", "Purchase price"),
  money("rehab_budget", "Rehab budget"),
  money("after_repair_value", "After repair value"),
  money("mortgage_amount", "Mortgage"),
  money("monthly_mortgage_payment", "Monthly mortgage payment"),
  link("lender_org_id", "Lender", "organization"),
  link("realtor_org_id", "Realtor", "organization"),
  link("contractor_org_id", "Contractor", "organization"),
  link("title_company_id", "Title company", "title company"),
  date("purchase_closing_date", "Purchase closing date"),
  date("sale_date", "Sale date"),
];

const ALLOCATION_FIELDS: Field[] = [
  money("allocation_amount", "Amount"),
  percent("interest_rate_percentage", "Interest rate"),
  choice("investment_type", "Interest type", AllocationInvestmentTypeEnum),
  percent("profit_split_percentage", "Profit split"),
  choice("payment_term", "Payment term", AllocationPaymentTermEnum),
  choice("investment_method", "Investment method", AllocationInvestmentMethodEnum),
  date("investment_date", "Investment date"),
  date("note_maturity_date", "Maturity date"),
];

const NAME = text("name", "Name");
const STATUS_FIELDS = [flag("is_default", "Default for new properties"), flag("include_in_arv", "Counts in portfolio totals")];
const PAYMENT_FIELDS = [money("amount", "Amount"), date("transfer_date", "Date")];
const INVESTOR_FIELDS = [date("investment_date", "Term start"), date("note_expiration_date", "Note expiration")];

function schemaOf(fields: Field[], required: string[] = []) {
  return Object.fromEntries(
    fields.map((f) => [f.key, required.includes(f.key) ? f.schema : f.schema.optional()]),
  ) as Record<string, z.ZodType>;
}

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const formatUSD = (value: number | string) => USD.format(Number(value));

async function display(type: FieldType, value: unknown): Promise<string> {
  if (value === null || value === undefined || value === "") return "none";
  if (type === "money") return formatUSD(value as number);
  if (type === "percent") return `${Number(value)}%`;
  if (type === "date") return formatDateOnly(String(value));
  if (type === "flag") return value ? "Yes" : "No";
  if (type === "text" || type === "choice") return String(value);
  return nameOf(await load(type, String(value)));
}

const given = (fields: Field[], args: ToolArgs) => fields.filter((f) => args[f.key] !== undefined);

/** Card lines for the fields that were given. */
function describeNew(fields: Field[], args: ToolArgs): Promise<ChangeDetail[]> {
  return Promise.all(given(fields, args).map(async (f) => ({ label: f.label, to: await display(f.type, args[f.key]) })));
}

/** Card lines and body for an edit, without the fields that would stay the same. */
async function describeEdit(fields: Field[], args: ToolArgs, current: Row) {
  const compared = await Promise.all(
    given(fields, args).map(async (f) => ({
      key: f.key,
      detail: {
        label: f.label,
        from: await display(f.type, current[f.key]),
        to: await display(f.type, args[f.key]),
      },
    })),
  );
  const changed = compared.filter(({ detail }) => detail.from !== detail.to);
  if (changed.length === 0) throw new CannotPropose("Nothing would change: the record already has these values.");
  return {
    details: changed.map((c) => c.detail),
    body: Object.fromEntries(changed.map((c) => [c.key, args[c.key]])),
  };
}

const bodyOf = (fields: Field[], args: ToolArgs) =>
  Object.fromEntries(given(fields, args).map((f) => [f.key, args[f.key]]));

/** The allocation routes read DD/MM/YYYY. */
function withAllocationDates(body: Record<string, unknown>) {
  const out = { ...body };
  for (const key of ["investment_date", "note_maturity_date"]) {
    if (out[key]) out[key] = formatDDMMYYYY(out[key] as string);
  }
  return out;
}

const today = () => new Date().toISOString().slice(0, 10);

const investmentTitle = (row: Row) => `${row.investor_org?.name}'s investment in ${row.project?.address}`;

// ─── Lists on the Configuration page ────────────────────────────────────────

const LISTS = {
  company: { kind: "company", path: "companies" },
  title_company: { kind: "title company", path: "title-companies" },
  project_status: { kind: "status", path: "project-statuses" },
} as const;

const listSchema = z.enum(["company", "title_company", "project_status"]);

function listFields(list: keyof typeof LISTS, args: ToolArgs): Field[] {
  if (list === "project_status") return [NAME, ...STATUS_FIELDS];
  if (given(STATUS_FIELDS, args).length > 0) {
    throw new CannotPropose("Only a project status can be the default or count in portfolio totals.");
  }
  return [NAME];
}

/** Organizations the assistant may edit: realtors and staff are tied to sign-ins. */
async function loadEditableOrg(id: string): Promise<Row> {
  const org = await load("organization", id);
  const types: string[] = org.org_types ?? [];
  if (types.includes("internal")) throw new CannotPropose("The staff organization cannot be changed from the chat.");
  return org;
}

// ─── Tools ──────────────────────────────────────────────────────────────────

export const CHANGE_TOOLS: ChangeTool[] = [
  {
    name: "create_project",
    label: "Preparing a new property",
    description: "Prepare a new project (property). Without a status it gets the default one.",
    module: ModuleKey.PROJECT_BOARD,
    action: "can_create",
    schema: z.object(schemaOf(PROJECT_FIELDS, ["address", "company_id"])),
    propose: async (args) => ({
      title: `Add property ${args.address}`,
      details: await describeNew(PROJECT_FIELDS, args),
      request: { method: "POST", path: "/api/projects", body: bodyOf(PROJECT_FIELDS, args) },
    }),
  },
  {
    name: "update_project",
    label: "Preparing a property change",
    description: "Prepare an edit to a project: address, status, company, prices, mortgage, partners or dates. Pass only what changes.",
    module: ModuleKey.PROJECT_BOARD,
    action: "can_edit",
    schema: z.object({ id: recordId("Project"), ...schemaOf(PROJECT_FIELDS) }),
    propose: async (args) => {
      const project = await load("property", args.id);
      const { details, body } = await describeEdit(PROJECT_FIELDS, args, project);
      return { title: `Edit property ${project.address}`, details, request: { method: "PUT", path: `/api/projects/${args.id}`, body } };
    },
  },
  {
    name: "delete_project",
    label: "Preparing a deletion",
    description: "Prepare deleting a project. Not possible while it has active investments.",
    module: ModuleKey.PROJECT_BOARD,
    action: "can_delete",
    schema: z.object({ id: recordId("Project") }),
    propose: async ({ id }) => {
      const project = await load("property", id);
      const allocations: Row[] = project.allocations ?? [];
      if (allocations.some((a) => a.status === AllocationStatusEnum.ACTIVE)) {
        throw new CannotPropose("This property has active investments, so it cannot be deleted. They must be closed or moved first.");
      }
      return {
        title: `Delete property ${project.address}`,
        details: allocations.length > 0 ? [{ label: "Past investments also deleted", to: String(allocations.length) }] : [],
        isDestructive: true,
        request: { method: "DELETE", path: `/api/projects/${id}` },
      };
    },
  },
  {
    name: "close_project",
    label: "Preparing a closeout",
    description: "Prepare closing out a project: sets today as its closing date, ends all its investments and marks their payments as settled. Not the same as changing its status.",
    module: ModuleKey.PROJECT_BOARD,
    action: "can_edit",
    schema: z.object({ id: recordId("Project") }),
    propose: async ({ id }) => {
      const project = await load("property", id);
      if (project.closing_date) throw new CannotPropose("This property is already closed out.");
      const active = ((project.allocations ?? []) as Row[]).filter((a) => a.status === AllocationStatusEnum.ACTIVE);
      const total = active.reduce((sum, a) => sum + Number(a.allocation_amount), 0);
      return {
        title: `Close out property ${project.address}`,
        details: [
          { label: "Closing date", to: formatDateOnly(today()) },
          { label: "Active investments ended", to: `${active.length} (${formatUSD(total)})` },
        ],
        isDestructive: true,
        request: { method: "POST", path: `/api/projects/${id}/close` },
      };
    },
  },
  {
    name: "create_allocation",
    label: "Preparing a new investment",
    description: "Prepare a new allocation: one investor's money in one project. The default interest type is annual interest, paid monthly.",
    module: ModuleKey.INVESTORS,
    action: "can_create",
    schema: z.object({
      investor_org_id: recordId("Investor"),
      project_id: recordId("Project"),
      ...schemaOf(ALLOCATION_FIELDS, ["allocation_amount", "interest_rate_percentage", "investment_date"]),
    }),
    propose: async (input) => {
      // Stated on the card, so the user confirms the defaults too.
      const args: ToolArgs = {
        investment_type: AllocationInvestmentTypeEnum.ANNUAL_INTEREST,
        payment_term: AllocationPaymentTermEnum.MONTHLY,
        investment_method: AllocationInvestmentMethodEnum.CASH,
        ...input,
      };
      const [investor, project] = await Promise.all([load("investor", args.investor_org_id), load("property", args.project_id)]);
      return {
        title: `Add an investment by ${investor.name} in ${project.address}`,
        details: await describeNew(ALLOCATION_FIELDS, args),
        request: {
          method: "POST",
          path: "/api/allocations",
          body: {
            investor_org_id: args.investor_org_id,
            project_id: args.project_id,
            company_id: project.company_id,
            ...withAllocationDates(bodyOf(ALLOCATION_FIELDS, args)),
          },
        },
      };
    },
  },
  {
    name: "update_allocation",
    label: "Preparing an investment change",
    description: "Prepare an edit to an allocation's amount, rate, terms or dates. Pass only what changes. To move money to another project use move_allocation.",
    module: ModuleKey.INVESTORS,
    action: "can_edit",
    schema: z.object({ id: recordId("Allocation"), ...schemaOf(ALLOCATION_FIELDS) }),
    propose: async (args) => {
      const allocation = await load("investment", args.id);
      const { details, body } = await describeEdit(ALLOCATION_FIELDS, args, allocation);
      return {
        title: `Edit ${investmentTitle(allocation)}`,
        details,
        request: { method: "PUT", path: `/api/allocations/${args.id}`, body: withAllocationDates(body) },
      };
    },
  },
  {
    name: "delete_allocation",
    label: "Preparing a deletion",
    description: "Prepare deleting an allocation. Not possible once payments are recorded on it.",
    module: ModuleKey.INVESTORS,
    action: "can_delete",
    schema: z.object({ id: recordId("Allocation") }),
    propose: async ({ id }) => {
      const allocation = await load("investment", id);
      if (allocation.transactions?.length > 0) {
        throw new CannotPropose("This investment has recorded payments, so it cannot be deleted. The payments must be deleted first.");
      }
      return {
        title: `Delete ${investmentTitle(allocation)}`,
        details: [{ label: "Amount", to: formatUSD(allocation.allocation_amount) }],
        isDestructive: true,
        request: { method: "DELETE", path: `/api/allocations/${id}` },
      };
    },
  },
  {
    name: "move_allocation",
    label: "Preparing a reallocation",
    description: "Prepare moving all or part of an investor's money from one project to one or more others. Read the allocation first: principal cannot exceed allocation_amount, and interest cannot exceed accrued_interest.",
    module: ModuleKey.INVESTORS,
    action: "can_edit",
    schema: z.object({
      id: recordId("Allocation"),
      destinations: z
        .array(
          z.object({
            project_id: recordId("Destination project"),
            principal: z.number().min(0).max(MAX_MONEY),
            interest: z.number().min(0).max(MAX_MONEY).optional().describe("Accrued interest to move, default 0"),
          }),
        )
        .min(1)
        .max(10),
      date: isoDate.optional().describe("YYYY-MM-DD, default today"),
    }),
    propose: async (args) => {
      const allocation = await load("investment", args.id);
      const when: string = args.date ?? today();
      const destinations = (args.destinations as Row[]).map((d) => ({ ...d, interest: d.interest ?? 0 })) as Row[];
      const names = await Promise.all(destinations.map(async (d) => nameOf(await load("property", d.project_id))));
      return {
        title: `Move ${investmentTitle(allocation)}`,
        details: [
          { label: "Invested now", to: formatUSD(allocation.allocation_amount) },
          ...destinations.map((d, i) => ({
            label: `To ${names[i]}`,
            to: `${formatUSD(d.principal)} principal, ${formatUSD(d.interest)} interest`,
          })),
          { label: "Date", to: formatDateOnly(when) },
        ],
        isDestructive: true,
        request: { method: "POST", path: `/api/allocations/${args.id}/reallocate`, body: { destinations, date: when } },
      };
    },
  },
  {
    name: "capitalize_allocation",
    label: "Preparing to capitalize interest",
    description: "Prepare adding a compounded-interest allocation's accrued interest to its principal. Only possible once its anniversary has passed.",
    module: ModuleKey.INVESTORS,
    action: "can_edit",
    schema: z.object({ id: recordId("Allocation") }),
    propose: async ({ id }) => {
      const allocation = await load("investment", id);
      if (allocation.investment_type !== AllocationInvestmentTypeEnum.COMPOUNDED_INTEREST) {
        throw new CannotPropose("Only compounded-interest investments capitalize.");
      }
      return {
        title: `Capitalize interest on ${investmentTitle(allocation)}`,
        details: [
          { label: "Principal now", to: formatUSD(allocation.allocation_amount) },
          { label: "Added to principal", to: "Interest up to the anniversary" },
        ],
        isDestructive: true,
        request: { method: "POST", path: `/api/allocations/${id}/rebase` },
      };
    },
  },
  {
    name: "create_payment",
    label: "Preparing a payment",
    description: "Prepare recording a payment (distribution) made to an investor for one project. This records it; it does not transfer money.",
    module: ModuleKey.INVESTORS,
    action: "can_create",
    schema: z.object({
      to_org_id: recordId("Investor"),
      project_id: recordId("Project"),
      amount: z.number().positive().max(MAX_MONEY),
      transfer_date: isoDate.optional().describe("YYYY-MM-DD, default today"),
    }),
    propose: async (input) => {
      const args: ToolArgs = { transfer_date: today(), ...input };
      const [investor, project] = await Promise.all([load("investor", args.to_org_id), load("property", args.project_id)]);
      return {
        title: `Record a payment to ${investor.name}`,
        details: [{ label: "Property", to: project.address }, ...(await describeNew(PAYMENT_FIELDS, args))],
        request: {
          method: "POST",
          path: "/api/transactions",
          body: { to_org_id: args.to_org_id, project_id: args.project_id, ...bodyOf(PAYMENT_FIELDS, args) },
        },
      };
    },
  },
  {
    name: "update_payment",
    label: "Preparing a payment change",
    description: "Prepare correcting a recorded payment's amount or date.",
    module: ModuleKey.INVESTORS,
    action: "can_edit",
    schema: z.object({ id: recordId("Transaction"), amount: z.number().positive().max(MAX_MONEY).optional(), transfer_date: isoDate.optional() }),
    propose: async (args) => {
      const payment = await load("payment", args.id);
      const { details, body } = await describeEdit(PAYMENT_FIELDS, args, payment);
      return {
        title: `Edit a payment to ${payment.to_org?.name} for ${payment.allocation?.project?.address}`,
        details,
        request: { method: "PUT", path: `/api/transactions/${args.id}`, body },
      };
    },
  },
  {
    name: "delete_payment",
    label: "Preparing a deletion",
    description: "Prepare deleting a recorded payment.",
    module: ModuleKey.INVESTORS,
    action: "can_delete",
    schema: z.object({ id: recordId("Transaction") }),
    propose: async ({ id }) => {
      const payment = await load("payment", id);
      return {
        title: `Delete a payment to ${payment.to_org?.name} for ${payment.allocation?.project?.address}`,
        details: await describeNew(PAYMENT_FIELDS, payment),
        isDestructive: true,
        request: { method: "DELETE", path: `/api/transactions/${id}` },
      };
    },
  },
  {
    name: "create_list_item",
    label: "Preparing a new list entry",
    description: "Prepare a new company, title company or project status.",
    module: ModuleKey.DROPDOWN_CONFIGURATION,
    action: "can_create",
    schema: z.object({ list: listSchema, ...schemaOf([NAME, ...STATUS_FIELDS], ["name"]) }),
    propose: async (args) => {
      const list = args.list as keyof typeof LISTS;
      const fields = listFields(list, args);
      return {
        title: `Add ${LISTS[list].kind} ${args.name}`,
        details: await describeNew(fields, args),
        request: { method: "POST", path: `/api/${LISTS[list].path}`, body: bodyOf(fields, args) },
      };
    },
  },
  {
    name: "update_list_item",
    label: "Preparing a list change",
    description: "Prepare renaming a company, title company or project status, or changing a status's settings.",
    module: ModuleKey.DROPDOWN_CONFIGURATION,
    action: "can_edit",
    schema: z.object({ list: listSchema, id: recordId("Record"), ...schemaOf([NAME, ...STATUS_FIELDS]) }),
    propose: async (args) => {
      const list = args.list as keyof typeof LISTS;
      const item = await load(LISTS[list].kind, args.id);
      const { details, body } = await describeEdit(listFields(list, args), args, item);
      return {
        title: `Edit ${LISTS[list].kind} ${item.name}`,
        details,
        request: { method: "PUT", path: `/api/${LISTS[list].path}/${args.id}`, body },
      };
    },
  },
  {
    name: "delete_list_item",
    label: "Preparing a deletion",
    description: "Prepare deleting a company, title company or project status. Refused while properties use it.",
    module: ModuleKey.DROPDOWN_CONFIGURATION,
    action: "can_delete",
    schema: z.object({ list: listSchema, id: recordId("Record") }),
    propose: async (args) => {
      const { kind, path } = LISTS[args.list as keyof typeof LISTS];
      const item = await load(kind, args.id);
      return {
        title: `Delete ${kind} ${item.name}`,
        details: [],
        isDestructive: true,
        request: { method: "DELETE", path: `/api/${path}/${args.id}` },
      };
    },
  },
  {
    name: "update_organization",
    label: "Preparing an organization change",
    description: "Prepare renaming an investor entity, lender, realtor or contractor, or changing an investor's term start or note expiration date. Contact people are edited on the page.",
    module: ModuleKey.USER_MANAGEMENT,
    action: "can_edit",
    schema: z.object({ id: recordId("Organization"), ...schemaOf([NAME, ...INVESTOR_FIELDS]) }),
    propose: async (args) => {
      const org = await loadEditableOrg(args.id);
      if (!org.org_types.includes("investor") && given(INVESTOR_FIELDS, args).length > 0) {
        throw new CannotPropose("Only investors have a term start and note expiration date.");
      }
      const { details, body } = await describeEdit([NAME, ...INVESTOR_FIELDS], args, org);
      return { title: `Edit ${org.name}`, details, request: { method: "PUT", path: `/api/orgs/${args.id}`, body } };
    },
  },
  {
    name: "delete_organization",
    label: "Preparing a deletion",
    description: "Prepare deleting an investor entity, lender or contractor. Refused while it has investments or active projects.",
    module: ModuleKey.USER_MANAGEMENT,
    action: "can_delete",
    schema: z.object({ id: recordId("Organization") }),
    propose: async ({ id }) => {
      const org = await loadEditableOrg(id);
      if (org.org_types.includes("realtor")) {
        throw new CannotPropose("Deleting a realtor also removes sign-ins. The user must do it on the Configuration page.");
      }
      if (org.org_types.length !== 1) {
        throw new CannotPropose("This organization has more than one role. The user must remove it on the Configuration page.");
      }
      return {
        title: `Delete ${org.org_types[0]} ${org.name}`,
        details: [],
        isDestructive: true,
        request: { method: "DELETE", path: `/api/orgs/${id}` },
      };
    },
  },
];

async function runChangeTool(changeTool: ChangeTool, args: ToolArgs): Promise<[string, ProposedChange | undefined]> {
  try {
    const proposal = await changeTool.propose(args);
    const change: ProposedChange = { id: randomUUID(), isDestructive: false, ...proposal };
    return [
      JSON.stringify({
        result: "Prepared, not saved. The user now sees a card with these details and a Confirm button.",
        title: change.title,
        details: change.details,
      }),
      change,
    ];
  } catch (error) {
    if (error instanceof CannotPropose) return [JSON.stringify({ error: error.message }), undefined];
    throw error;
  }
}

/** The changes this user may propose. Empty for anyone who can only view. */
export function buildChangeTools(permissions: ModulePermissions): StructuredToolInterface[] {
  return CHANGE_TOOLS.filter((t) => hasModulePermission(permissions, t.module, t.action)).map((t) =>
    tool(async (args) => runChangeTool(t, args as ToolArgs), {
      name: t.name,
      description: t.description,
      schema: t.schema,
      responseFormat: "content_and_artifact",
    }),
  );
}
