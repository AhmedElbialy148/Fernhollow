/**
 * The internal organization id used as the default org for staff users.
 *
 * F-22: overridable via the `INTERNAL_ORG_ID` env var so the value isn't pinned
 * to one hard-coded UUID across environments. The literal stays as the fallback
 * (and is what the client bundle resolves, since the non-`NEXT_PUBLIC_` env var
 * is server-only).
 */
export const INTERNAL_ORG_ID =
  process.env.INTERNAL_ORG_ID || "019c0000-0000-7000-8000-000000000001";

/** Fixed id of the admin account created by prisma/seed.ts. */
export const SEED_ADMIN_USER_ID = "019c0000-0000-7000-8000-0000000000a1";

export enum RoleEnum {
  ADMIN = "admin",
  MANAGEMENT = "management",
  PROJECT_MANAGER = "project_manager",
  REALTOR = "realtor",
  MARKETING = "marketing",
  INVESTMENT_ADMIN = "investment_admin",
  USER = "user",
}

/** Keys matching `app_modules.key` in the DB. */
export enum ModuleKey {
  DASHBOARD = "dashboard",
  PROJECT_BOARD = "project_board",
  INVESTORS = "investors",
  MONTHLY_DISTRIBUTIONS = "monthly_distributions",
  NOTE_EXPIRATIONS = "note_expirations",
  NEWSLETTER_TRACKER = "newsletter_tracker",
  DROPDOWN_CONFIGURATION = "dropdown_configuration",
  USER_MANAGEMENT = "user_management",
}

export enum AllocationStatusEnum {
  ACTIVE = "active",
  INACTIVE = "inactive",
}

export enum AllocationPaymentTermEnum {
  MONTHLY = "monthly",
  ANNUALLY = "annually",
  AT_MATURITY = "at maturity",
}

/**
 * How to read `allocations.interest_rate_percentage`, and whether interest capitalizes.
 *
 * This is the **rate period**, not the payout schedule — `payment_term` owns payouts and
 * must never influence accrual. See `resolveInterestBasis` in @/lib/interest-basis.
 */
export enum AllocationInvestmentTypeEnum {
  /** Stored rate is annual; simple interest. The default for new allocations. */
  ANNUAL_INTEREST = "annual interest",
  /** Stored rate is annual; capitalizes into principal on each anniversary. */
  COMPOUNDED_INTEREST = "compounded interest",
  /** Stored rate is **per month**; annualized as rate x 12. */
  MONTHLY_INTEREST = "monthly interest",
  /** No interest — the investor takes an ownership share instead. */
  PROFIT_SPLIT = "profit split",
}

/** Tooltip for the Interest Type control, spelling out what the choice actually changes. */
export const INTEREST_TYPE_HINT =
  "How the interest rate is read. Annual Interest: the rate is per year. Monthly Interest: the rate is per month (annualized x12). Compounded Interest: annual rate, with interest folded into principal each anniversary. Separate from Payment Term, which only sets how often interest is paid out.";

/**
 * The period the stored rate is expressed in, for labelling the rate input.
 * Keep in step with `resolveInterestBasis` in @/lib/interest-basis.
 */
export function interestRatePeriodLabel(investmentType: string | null | undefined): string {
  const t = (investmentType ?? "").toLowerCase().trim();
  if (t === AllocationInvestmentTypeEnum.MONTHLY_INTEREST) return "monthly";
  if (t === AllocationInvestmentTypeEnum.PROFIT_SPLIT) return "n/a";
  return "annual";
}

export enum AllocationInvestmentMethodEnum {
  CASH = "cash",
  IRA = "IRA",
  TRUST = "trust",
}

export enum OrgTypeEnum {
  INTERNAL = "internal",
  INVESTOR = "investor",
  LENDER = "lender",
  REALTOR = "realtor",
  CONTRACTOR = "contractor",
}

/**
 * Filter labels for the project board's Closeout column.
 *
 * Shared between the client column config and the API facet
 * (`needs_closeout_unique_values`) so the column-header picker and the top filter box
 * present — and send — identical values. Lives here rather than in the feature config
 * because the API route must not import client component code.
 */
export const CLOSEOUT_NEEDED_LABEL = "Needs closeout";
export const CLOSEOUT_CLEAR_LABEL = "No action needed";
