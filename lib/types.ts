import type { ModuleKey } from './constants';

// General domain interfaces based on Prisma schema

export type OrgType = 'internal' | 'investor' | 'lender' | 'realtor' | 'contractor';

export interface Role {
  id: string;
  key: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string | null;
  name: string | null;
  phone?: string | null;
  /** Mailing / contact address when set on the user profile */
  address?: string | null;
  avatar?: string | null;
  created_at: string;
  updated_at: string;
  org_memberships?: OrgMember[];
}

export interface Org {
  id: string;
  name: string;
  org_types: OrgType[];
  created_at: string;
  updated_at: string;
  color_bg?: string | null;
  color_text?: string | null;
  /**
   * When this investor's note expires (YYYY-MM-DD). Investor-level and the one Fernhollow
   * tracks; `Allocation.note_maturity_date` is the per-investment equivalent and still exists
   * for investors who commit deal by deal.
   */
  note_expiration_date?: string | null;
  /** When this investor's term starts; seeds the default for new allocations. */
  investment_date?: string | null;
}

export interface OrgMember {
  org_id: string;
  user_id: string;
  role_id: string;
  created_at: string;
  org?: Org;
  user?: User;
  role?: Role;
}

/** Per-module permission flags returned from the API. */
export interface ModulePermission {
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
}

/** Map of module key → permission flags for the current user. */
export type ModulePermissions = Partial<Record<ModuleKey, ModulePermission>>;

export interface Company {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  color_bg?: string | null;
  color_text?: string | null;
}

export interface TitleCompany {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
  color_bg?: string | null;
  color_text?: string | null;
}

export interface Project {
  id: string;
  company_id: string;
  project_status_id: string;
  lender_org_id: string | null;
  realtor_org_id: string | null;
  contractor_org_id?: string | null;
  title_company_id?: string | null;
  address: string;
  purchase_price: number | null;
  rehab_budget: number | null;
  after_repair_value: number | null;
  mortgage_amount: number | null;
  monthly_mortgage_payment: number | null;
  purchase_closing_date: string | null;
  sale_date: string | null;
  created_at: string;
  updated_at: string;
  color_bg?: string | null;
  color_text?: string | null;
  manual_sorting?: number | null;
  company?: Company;
  project_status?: ProjectStatus;
  lender_org?: Org;
  realtor_org?: Org;
  contractor_org?: Org;
  title_company?: TitleCompany;
  allocations?: Allocation[];
  // Calculated fields for UI
  total_cost?: number;
  equity?: number;
  investor_current_value?: number;
  investor_capital?: number;
  leverage_percentage?: number;
}

export interface AllocationMonthBreakdown {
  label: string;
  year: number;
  /** 1-based month (Jan = 1). */
  month: number;
  periodStart: string;
  periodEnd: string;
  days: number;
  accrual: number;
  manualTxInMonth: number;
  toBeCoveredStart: number;
  absorbed: number;
  toBeCoveredEnd: number;
  virtualAutoPayment: number;
  totalPaid: number;
  cumulativePaid: number;
  isCurrent: boolean;
  amountDue: number;
}

export interface Allocation {
  /** Populated when allocations include distribution/month breakdown (e.g. investor journey). */
  months?: AllocationMonthBreakdown[];
  id: string;
  status: string;
  investor_org_id: string;
  company_id?: string | null;
  created_by_user_id: string;
  project_id: string;
  allocation_amount: number;
  /**
   * Principal that interest accrues on; null means use `allocation_amount`. Set on
   * reallocation so transferred interest does not itself earn interest.
   */
  accrual_basis_amount?: number | null;
  /** Provenance when this position came from a reallocation or a capitalization. */
  source_allocation_id?: string | null;
  interest_rate_percentage: number;
  investment_method: string;
  investment_date: string;
  investment_type: string;
  profit_split_percentage: number | null;
  payment_term: string;
  /** Dynamically computed by mapAllocationsVariables from distribution engine (not a DB column). */
  distributed_to_date: number;
  note_maturity_date: string | null;
  inactive_date: string | null;
  created_at: string;
  updated_at: string;
  investor_org?: Org;
  project?: Project;
  company?: Company;
  created_by?: User;
  accrued_interest: number;
  transactions?: Transaction[];
  // Calculated fields from distribution engine
  accrued_interest_gross?: number;
  amount_due?: number;
  current_investment?: number;
  days_left?: number | null;
  // From distributions API (project closeout view)
  paidToDate?: number | null;
  amountDue?: number;
}

export interface Transaction {
  id: string;
  from_company_id: string;
  to_org_id: string;
  amount: number;
  allocation_id: string;
  project_id: string;
  created_at: string;
  updated_at: string;
  type?: string | null;
  transfer_date?: string | null;
  from_date?: string | null;
  from_company?: Company;
  to_org?: Org;
  allocation?: Allocation;
  project?: Project;
}

export interface ProjectStatus {
  id: string;
  name: string;
  sort_order: number;
  is_default: boolean;
  /**
   * Whether projects in this status count toward the portfolio totals. Despite the name it
   * governs all three board/dashboard figures — ARV, equity and investor capital — not ARV
   * alone. Admin-controlled from Configuration → Project Status.
   */
  include_in_arv: boolean;
  created_at: string;
  updated_at: string;
  color_bg?: string | null;
  color_text?: string | null;
}