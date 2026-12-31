/**
 * The assistant's tools, one per read API.
 *
 * A tool calls the existing route handler in process, inside the user's own request. The
 * route's guards and row scoping therefore decide what the user may see, exactly as they do
 * for the UI. Do not query the database from here.
 */
import { NextRequest } from "next/server";
import { tool, type StructuredToolInterface } from "@langchain/core/tools";
import { z } from "zod";
import { ModuleKey } from "@/lib/constants";
import { hasModulePermission } from "@/lib/utils";
import type { ModulePermissions } from "@/lib/types";
import type { NextRouteHandler } from "@/shared/api/types";
import { shapeResult } from "./shape-result";

import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getProjects } from "@/app/api/projects/with-facets/route";
import { GET as getProject } from "@/app/api/projects/[id]/route";
import { GET as getAllocations } from "@/app/api/allocations/route";
import { GET as getAllocation } from "@/app/api/allocations/[id]/route";
import { GET as getDistributions } from "@/app/api/allocations/distributions/route";
import { GET as getAllocationReport } from "@/app/api/allocations/facets/route";
import { GET as getInvestors } from "@/app/api/orgs/investors-with-facets/route";
import { GET as getTransactions } from "@/app/api/transactions/route";
import { GET as getTransaction } from "@/app/api/transactions/[id]/route";
import { GET as getCompanies } from "@/app/api/companies/route";
import { GET as getCompany } from "@/app/api/companies/[id]/route";
import { GET as getTitleCompanies } from "@/app/api/title-companies/route";
import { GET as getTitleCompany } from "@/app/api/title-companies/[id]/route";
import { GET as getProjectStatuses } from "@/app/api/project-statuses/route";
import { GET as getProjectStatus } from "@/app/api/project-statuses/[id]/route";
import { GET as getOrgs } from "@/app/api/orgs/route";
import { GET as getOrg } from "@/app/api/orgs/[id]/route";
import { GET as getOrgMembers } from "@/app/api/org-members/route";
import { GET as getUsers } from "@/app/api/users/route";
import { GET as getUser } from "@/app/api/users/[id]/route";
import { GET as getMe } from "@/app/api/users/me/route";
import { GET as getRoles } from "@/app/api/roles/route";

/** Already validated by the tool's schema before `call` runs. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ToolArgs = Record<string, any>;
type Query = Record<string, string | number | string[] | undefined>;

interface ApiCall {
  handler: NextRouteHandler;
  /** Path under /api, for logs and URL parsing. */
  path: string;
  id?: string;
  query?: Query;
}

interface AssistantTool {
  name: string;
  /** Shown in the chat while the tool runs. */
  label: string;
  description: string;
  /** Hides the tool from users without `can_view`. The route enforces it regardless. */
  module?: ModuleKey;
  schema: z.ZodObject;
  dropKeys?: string[];
  call: (args: ToolArgs) => ApiCall;
}

const id = (of: string) => z.uuid().describe(`${of} id, taken from another tool's result`);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const paging = {
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional().describe("Rows per page, default 20"),
};
const pageQuery = (args: ToolArgs): Query => ({ page: args.page, limit: args.limit ?? 20 });

/** A tool that lists records, or returns one when given an id. */
function listOrOne(
  config: Omit<AssistantTool, "call" | "schema">,
  path: string,
  list: NextRouteHandler,
  one: NextRouteHandler,
  searchParam: string,
  extraQuery: Query = {},
): AssistantTool {
  return {
    ...config,
    schema: z.object({
      id: id("Record").optional().describe("Return only this record, in full"),
      search: z.string().optional().describe("Part of the name"),
      ...paging,
    }),
    call: (args) =>
      args.id
        ? { handler: one, path: `${path}/${args.id}`, id: args.id }
        : { handler: list, path, query: { ...extraQuery, [searchParam]: args.search, ...pageQuery(args) } },
  };
}

export const ASSISTANT_TOOLS: AssistantTool[] = [
  {
    name: "get_portfolio_summary",
    label: "Reading the portfolio summary",
    description:
      "Portfolio totals: number of live projects, ARV, mortgages, private investment, accrued interest, distributed, net equity, notes expiring in 30 days, and projects and ARV by status and by company. Use it for any 'total' or 'overall' question.",
    module: ModuleKey.DASHBOARD,
    schema: z.object({
      companies: z.array(z.string()).optional().describe("Exact company names"),
      investors: z.array(z.string()).optional().describe("Exact investor names"),
      projects: z.array(z.string()).optional().describe("Exact project addresses"),
    }),
    dropKeys: ["tableRows"],
    call: (args) => ({
      handler: getDashboard,
      path: "dashboard",
      query: {
        company: args.companies?.join(";;"),
        investor: args.investors?.join(";;"),
        project: args.projects?.join(";;"),
      },
    }),
  },
  {
    name: "search_projects",
    label: "Searching properties",
    description:
      "Find projects (properties) with owner, lender, status, purchase price, rehab budget, after repair value, mortgage, investor capital, equity, leverage and whether closeout is needed. `total` counts every match and `summary` totals them.",
    schema: z.object({
      search: z.string().optional().describe("Part of an address, company or lender name"),
      statuses: z.array(z.string()).optional().describe("Exact status names, as they appear in other results"),
      min_after_repair_value: z.number().optional(),
      max_after_repair_value: z.number().optional(),
      min_equity: z.number().optional(),
      max_equity: z.number().optional(),
      min_leverage_percentage: z.number().optional(),
      max_leverage_percentage: z.number().optional(),
      purchased_from: isoDate.optional(),
      purchased_to: isoDate.optional(),
      sort_by: z
        .enum(["address", "after_repair_value", "mortgage_amount", "purchase_price", "rehab_budget", "purchase_closing_date", "investor_capital", "equity", "leverage_percentage"])
        .optional(),
      sort_direction: z.enum(["asc", "desc"]).optional(),
      ...paging,
    }),
    call: (args) => ({
      handler: getProjects,
      path: "projects/with-facets",
      query: {
        search: args.search,
        status: args.statuses?.join(","),
        after_repair_value_filter_from: args.min_after_repair_value,
        after_repair_value_filter_to: args.max_after_repair_value,
        equity_filter_from: args.min_equity,
        equity_filter_to: args.max_equity,
        leverage_percentage_filter_from: args.min_leverage_percentage,
        leverage_percentage_filter_to: args.max_leverage_percentage,
        purchase_closing_date_filter_start: args.purchased_from,
        purchase_closing_date_filter_end: args.purchased_to,
        sort: args.sort_by && `${args.sort_by}:${args.sort_direction ?? "desc"}`,
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "get_project",
    label: "Opening a property",
    description: "One project in full, including its allocations and their transactions.",
    schema: z.object({ id: id("Project") }),
    dropKeys: ["months"],
    call: (args) => ({ handler: getProject, path: `projects/${args.id}`, id: args.id }),
  },
  {
    name: "list_allocations",
    label: "Reading investments",
    description:
      "Allocations (one investor's money in one project): property, amount, interest rate, payment term, maturity date, accrued interest, amount due and paid to date. Newest first.",
    schema: z.object({
      investor_ids: z.array(z.uuid()).optional().describe("Investor org ids, from search_investors"),
      project_ids: z.array(z.uuid()).optional().describe("Project ids, from search_projects"),
      ...paging,
    }),
    dropKeys: ["months", "transactions"],
    call: (args) => ({
      handler: getAllocations,
      path: "allocations",
      query: {
        investorOrgIds: args.investor_ids?.join(","),
        projectIds: args.project_ids?.join(","),
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "get_allocation",
    label: "Opening an investment",
    description: "One allocation in full, with its month-by-month breakdown and transactions.",
    schema: z.object({ id: id("Allocation") }),
    call: (args) => ({ handler: getAllocation, path: `allocations/${args.id}`, id: args.id }),
  },
  {
    name: "list_distributions",
    label: "Reading monthly distributions",
    description:
      "The monthly distributions report: what is due to each investor and mortgage payments, for one month. `summary` totals every match, not only this page.",
    module: ModuleKey.MONTHLY_DISTRIBUTIONS,
    schema: z.object({
      month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).describe("YYYY-MM"),
      investor_search: z.string().optional(),
      investor_ids: z.array(z.uuid()).optional(),
      project_ids: z.array(z.uuid()).optional(),
      sort_by: z.enum(["date", "investor", "property", "amount", "accruedInterest", "noteMaturityDate"]).optional(),
      sort_direction: z.enum(["asc", "desc"]).optional(),
      ...paging,
    }),
    // The report does not say whether a rate is monthly or annual; list_allocations does.
    dropKeys: ["interestRate"],
    call: (args) => ({
      handler: getDistributions,
      path: "allocations/distributions",
      query: {
        month: args.month,
        investor_search: args.investor_search,
        investorOrgIds: args.investor_ids?.join(","),
        projectIds: args.project_ids?.join(","),
        sort: args.sort_by && `${args.sort_by}:${args.sort_direction ?? "desc"}`,
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "list_note_expirations",
    label: "Checking note expirations",
    description: "Investor notes with expiration date and days left, soonest first. Negative days mean already expired.",
    module: ModuleKey.NOTE_EXPIRATIONS,
    schema: z.object({
      investor_search: z.string().optional(),
      property_search: z.string().optional(),
      expires_from: isoDate.optional(),
      expires_to: isoDate.optional(),
      ...paging,
    }),
    dropKeys: ["rate"],
    call: (args) => ({
      handler: getAllocationReport,
      path: "allocations/facets",
      query: {
        report: "expirations",
        investor_search: args.investor_search,
        property_search: args.property_search,
        expiration_date_start: args.expires_from,
        expiration_date_end: args.expires_to,
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "list_newsletter_recipients",
    label: "Reading the newsletter list",
    description: "Newsletter tracker: which investors receive updates for which property and company.",
    module: ModuleKey.NEWSLETTER_TRACKER,
    schema: z.object({
      investor_search: z.string().optional(),
      property_search: z.string().optional(),
      company_search: z.string().optional(),
      ...paging,
    }),
    call: (args) => ({
      handler: getAllocationReport,
      path: "allocations/facets",
      query: {
        report: "newsletter",
        investor_search: args.investor_search,
        property_search: args.property_search,
        company_search: args.company_search,
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "search_investors",
    label: "Searching investors",
    description:
      "Investor entities with contact name, total invested, note expiration date and their projects. `summary` totals every match.",
    module: ModuleKey.INVESTORS,
    schema: z.object({
      search: z.string().optional().describe("Part of the contact or entity name"),
      min_total_invested: z.number().optional(),
      max_total_invested: z.number().optional(),
      sort_by: z.enum(["name", "entity_name", "total_invested", "projects_count", "note_expiration_date"]).optional(),
      sort_direction: z.enum(["asc", "desc"]).optional(),
      ...paging,
    }),
    call: (args) => ({
      handler: getInvestors,
      path: "orgs/investors-with-facets",
      query: {
        search: args.search,
        totalInvested_filter_from: args.min_total_invested,
        totalInvested_filter_to: args.max_total_invested,
        sort: args.sort_by && `${args.sort_by}:${args.sort_direction ?? "desc"}`,
        ...pageQuery(args),
      },
    }),
  },
  {
    name: "list_transactions",
    label: "Reading payments",
    description: "Payments made to investors, newest first. Filter by investor or allocation, or pass an id for one payment.",
    schema: z.object({
      id: id("Transaction").optional(),
      investor_id: id("Investor org").optional(),
      allocation_id: id("Allocation").optional(),
      ...paging,
    }),
    call: (args) =>
      args.id
        ? { handler: getTransaction, path: `transactions/${args.id}`, id: args.id }
        : {
            handler: getTransactions,
            path: "transactions",
            query: { to_org_id: args.investor_id, allocation_id: args.allocation_id, ...pageQuery(args) },
          },
  },
  listOrOne(
    {
      name: "list_companies",
      label: "Reading companies",
      description: "Companies that own projects, with how many projects each has.",
      module: ModuleKey.DROPDOWN_CONFIGURATION,
    },
    "companies",
    getCompanies,
    getCompany,
    "search",
    { includeProjectsCount: "true" },
  ),
  listOrOne(
    {
      name: "list_title_companies",
      label: "Reading title companies",
      description: "Title companies used for closings.",
      module: ModuleKey.DROPDOWN_CONFIGURATION,
    },
    "title-companies",
    getTitleCompanies,
    getTitleCompany,
    "search",
  ),
  listOrOne(
    {
      name: "list_project_statuses",
      label: "Reading project statuses",
      description: "The project board's statuses, in board order.",
      module: ModuleKey.DROPDOWN_CONFIGURATION,
    },
    "project-statuses",
    getProjectStatuses,
    getProjectStatus,
    "search",
  ),
  {
    name: "list_organizations",
    label: "Reading organizations",
    description: "Organizations of any type: internal, investor, lender, realtor or contractor. Pass an id for one.",
    module: ModuleKey.USER_MANAGEMENT,
    schema: z.object({
      id: id("Organization").optional(),
      type: z.enum(["internal", "investor", "lender", "realtor", "contractor"]).optional(),
      search: z.string().optional().describe("Part of the name"),
      ...paging,
    }),
    call: (args) =>
      args.id
        ? { handler: getOrg, path: `orgs/${args.id}`, id: args.id }
        : { handler: getOrgs, path: "orgs", query: { org_type: args.type, search: args.search, ...pageQuery(args) } },
  },
  {
    name: "list_organization_members",
    label: "Reading organization members",
    description: "Which users belong to which organization, and their role there.",
    module: ModuleKey.USER_MANAGEMENT,
    schema: z.object({ org_id: id("Organization").optional(), user_id: id("User").optional(), ...paging }),
    call: (args) => ({
      handler: getOrgMembers,
      path: "org-members",
      query: { org_id: args.org_id, user_id: args.user_id, ...pageQuery(args) },
    }),
  },
  listOrOne(
    {
      name: "list_users",
      label: "Reading users",
      description: "Users of this app with their organizations and roles.",
      module: ModuleKey.USER_MANAGEMENT,
    },
    "users",
    getUsers,
    getUser,
    "name_search",
  ),
  {
    name: "list_roles",
    label: "Reading roles",
    description: "The roles a user can have.",
    module: ModuleKey.USER_MANAGEMENT,
    schema: z.object({}),
    call: () => ({ handler: getRoles, path: "roles", query: { limit: 100 } }),
  },
  {
    name: "get_my_profile",
    label: "Reading your profile",
    description: "The signed-in user's name, organizations, roles and permissions.",
    schema: z.object({}),
    call: () => ({ handler: getMe, path: "users/me" }),
  },
];

const LABELS = new Map(ASSISTANT_TOOLS.map((t) => [t.name, t.label]));

export function toolLabel(name: string): string {
  return LABELS.get(name) ?? "Looking something up";
}

async function runApiCall({ handler, path, id: recordId, query = {} }: ApiCall, dropKeys?: string[]): Promise<string> {
  const url = new URL(`/api/${path}`, "http://assistant.internal");
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }

  // GET only: tools must not be able to change data.
  const response = await handler(new NextRequest(url, { method: "GET" }), {
    params: Promise.resolve(recordId ? { id: recordId } : ({} as Record<string, string>)),
  });

  if (response.status === 401 || response.status === 403) {
    return JSON.stringify({ error: "The user does not have access to this information." });
  }
  if (response.status === 404) return JSON.stringify({ error: "Not found." });
  if (!response.ok) return JSON.stringify({ error: "This information could not be loaded right now." });
  return shapeResult(await response.json(), dropKeys);
}

/** The tools this user can use. */
export function buildTools(permissions: ModulePermissions): StructuredToolInterface[] {
  return ASSISTANT_TOOLS.filter((t) => !t.module || hasModulePermission(permissions, t.module, "can_view")).map((t) =>
    tool(async (args) => runApiCall(t.call(args as ToolArgs), t.dropKeys), {
      name: t.name,
      description: t.description,
      schema: t.schema,
    }),
  );
}
