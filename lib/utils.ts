import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { createClient } from "@/lib/supabase/server";
import {
  RoleEnum,
  AllocationStatusEnum,
  AllocationPaymentTermEnum,
  ModuleKey,
} from "./constants";
import type { ModulePermissions } from "./types";
import { accrualForPeriodUTC } from "./calculations";
import { computeAllocationDistribution } from "./monthly-distributions";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Sanitize a free-text search term for safe use inside a PostgREST `.or(...)`
 * filter string.
 *
 * PostgREST treats `,` `(` `)` `.` `:` as structural delimiters inside an
 * `or` expression, so an unsanitized term can break out of its `ilike` clause
 * and inject additional filters (F-16). We strip everything outside a safe
 * alphanumeric-plus-space class and collapse whitespace, leaving a value that
 * can only ever match as literal text.
 *
 * @param term - the raw, already-lowercased search term
 * @returns the term reduced to `[a-z0-9 ]`, trimmed and whitespace-collapsed
 */
export function sanitizeSearchTerm(term: string): string {
  return term.replace(/[^a-z0-9 ]/gi, " ").replace(/\s+/g, " ").trim();
}

// This check can be removed, it is just for tutorial purposes
export const hasEnvVars =
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/**
 * Parses a date string in DD/MM/YYYY format to a **UTC-midnight** Date.
 * Returns null if the format is invalid.
 *
 * UTC, not local: the result is written straight into a Postgres `DATE` column, and
 * Supabase serializes it with `toISOString()`. A local-midnight Date would therefore be
 * shifted by the *server's* offset before Postgres truncated it — 11 September submitted
 * from a UTC+3 host would land as the 10th. Vercel runs UTC so this never bit in
 * production, but the correctness should not depend on where the code happens to run.
 */
export function parseDDMMYYYY(dateString: string | null | undefined): Date | null {
  if (!dateString) return null;

  const parts = dateString.split('/');
  if (parts.length !== 3) return null;

  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1; // JS months are 0-indexed
  const year = parseInt(parts[2], 10);

  const date = new Date(Date.UTC(year, month, day));

  // Validate the date (e.g., 31/02/2024 would be invalid)
  if (date.getUTCFullYear() === year && date.getUTCMonth() === month && date.getUTCDate() === day) {
    return date;
  }

  return null;
}

/** Strict `YYYY-MM-DD` for API / Postgres `date` columns (projects). */
const ISO_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

export function parseIsoDateOnly(value: string | null | undefined): string | null {
  if (value == null) return null;
  const t = String(value).trim();
  return ISO_DATE_ONLY.test(t) ? t : null;
}

/**
 * Calendar date for `<input type="date">` from API values (`date` or ISO timestamp) without timezone shift.
 */
export function leadingIsoDateFromApi(value: string | null | undefined): string {
  if (!value) return "";
  const m = String(value).trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

// ─── Date-only values (Postgres DATE columns) ────────────────────────────────────────────
//
// A DATE column has no time and no timezone — "2026-09-11" is a calendar day, not an
// instant. The trap is that `new Date("2026-09-11")` parses as **UTC midnight**, so any
// local-timezone rendering of it lands on the previous evening west of Greenwich:
//
//   new Date("2026-09-11").toLocaleDateString("en-US")   // "9/10/2026" in New York
//
// A user in New York picked 11 September and the drawer redisplayed it as the 10th.
// Anyone east of Greenwich never sees it, which is why it survived so long.
//
// The write path is already safe: `<input type="date">` emits a plain "YYYY-MM-DD" string
// which is sent through untouched. Only rendering was broken, so the fix lives here:
// parse the calendar parts positionally, and format with an explicit UTC timezone so the
// viewer's offset can never move the day.
//
// Use these for DATE columns: orgs.note_expiration_date / investment_date,
// projects.purchase_closing_date / sale_date / closing_date, allocations.note_maturity_date
// / investment_date / inactive_date, transactions.transfer_date.
//
// Do NOT use them for created_at / updated_at — those are real instants, and rendering
// those in the reader's own timezone is correct. `formatDate` in utils/formatters.ts stays
// as it is for that.

/** Display format shared by every date-only field: "Sep 11, 2026". */
const DATE_ONLY_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
};

/**
 * Parse a date-only value into a UTC-midnight Date, ignoring any time or offset attached
 * to it.
 *
 * Accepts `"2026-09-11"`, `"2026-09-11T00:00:00Z"` and `"2026-09-11T19:00:00-05:00"` — all
 * three mean the same calendar day here, so only the leading `YYYY-MM-DD` is read. Passing
 * a `Date` reads its **UTC** parts, matching {@link parseUTCDate} and {@link todayUTC},
 * which is how every date-only Date in this codebase is built.
 *
 * @returns null when the value is empty or not a parseable calendar date.
 */
export function parseDateOnly(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (isNaN(value.getTime())) return null;
    return new Date(
      Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
    );
  }
  return parseUTCDate(String(value));
}

/**
 * Format a date-only value for display. Identical output in every timezone.
 *
 * @param value - A DATE column value. See the section note above for which columns qualify.
 * @param options - Overrides the default `"Sep 11, 2026"` shape. `timeZone` is always forced
 *   to UTC and cannot be overridden — that is the whole point of this function.
 * @param locale - BCP 47 tag. Defaults to `en-US`, the app's only locale today.
 * @returns The formatted date, or `""` when the value is empty or unparseable. Callers
 *   supply their own placeholder ("N/A", "Not set", "—") for the empty case.
 */
export function formatDateOnly(
  value: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = DATE_ONLY_FORMAT,
  locale = "en-US",
): string {
  const parsed = parseDateOnly(value);
  if (!parsed) return "";
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(parsed);
}

/**
 * Formats a date-only value as DD/MM/YYYY.
 *
 * Timezone-safe: reads the calendar parts rather than the local-time getters, so it no
 * longer needs the `+ 'T12:00:00'` noon padding its callers used to apply.
 */
export function formatDDMMYYYY(date: Date | string | null | undefined): string {
  const d = parseDateOnly(date);
  if (!d) return "";

  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();

  return `${day}/${month}/${year}`;
}

export function capitalizeFirstLetter(str: string) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function capitalizeAllFirstLetters(str: string) {
  return str.split(' ').map(word => capitalizeFirstLetter(word)).join(' ');
}

/**
 * Utility functions for mapping column keys to API filter parameter names
 */

/**
 * Maps a column key to the corresponding API search parameter name for string filters
 * @param columnKey - The column key from the table config
 * @returns The API parameter name for string search, or null if not a string filter
 */
export function getStringFilterParam(columnKey: string): string | null {

  // For other string filters, use the column key with _search suffix
  // Common string filter columns: address, status, etc.
  return `${columnKey}_search`;
}

/**
 * Maps a column key to the corresponding API filter parameter names for number range filters
 * @param columnKey - The column key from the table config (e.g., "after_repair_value", "mortgage_amount")
 * @returns Object with 'from' and 'to' parameter names, or null if not a number filter
 */
export function getNumberFilterParams(columnKey: string): { from: string; to: string } | null {
  // Generate parameter names directly from column key
  // Format: {columnKey}_filter_from and {columnKey}_filter_to
  return {
    from: `${columnKey}_filter_from`,
    to: `${columnKey}_filter_to`,
  };
}

/**
 * Maps a column key to the corresponding API filter parameter names for date range filters.
 * Params are always: {columnKey}_filter_start and {columnKey}_filter_end
 * (e.g. purchase_closing_date → purchase_closing_date_filter_start, purchase_closing_date_filter_end).
 */
export function getDateFilterParams(columnKey: string): { start: string; end: string } | null {
  return {
    start: `${columnKey}_filter_start`,
    end: `${columnKey}_filter_end`,
  };
}

/**
 * Converts filter items to API parameters based on column key and type
 * @param columnKey - The column key from the table config (e.g., "after_repair_value", "address")
 * @param items - Array of filter values (for text: array of strings, for range: [start, end])
 * @param type - The filter type: 'text', 'number', or 'date'
 * @param columnConfig - Optional column configuration with custom API parameter mapping
 * @returns Object with API parameter names as keys and values
 */
export function convertFilterToApiParams(
  columnKey: string,
  items: string[],
  type: string,
  columnConfig?: {
    filterApiParams?: {
      text?: string;
      number?: { from: string; to: string };
      date?: { start: string; end: string };
      isArray?: boolean;
      valueField?: 'id' | 'item';
    };
  }
): Record<string, string | number | string[]> {
  const params: Record<string, string | number | string[]> = {};
  
  if (type === 'text') {
    // Check for custom API parameter mapping first
    const customParam = columnConfig?.filterApiParams?.text;
    const stringParam = customParam || getStringFilterParam(columnKey);
    
    if (stringParam && items.length > 0) {
      // If isArray is true, send as array; otherwise send as comma-separated string or first item
      if (columnConfig?.filterApiParams?.isArray) {
        // For array parameters, send the full array
        params[stringParam] = items;
      } else {
        // For single value parameters, use first selection
        params[stringParam] = items[0];
      }
    }
  } else if (type === 'number') {
    // Check for custom API parameter mapping first
    const customParams = columnConfig?.filterApiParams?.number;
    const numberParams = customParams || getNumberFilterParams(columnKey);
    
    if (numberParams && items.length >= 2) {
      const from = items[0];
      const to = items[1];
      if (from && from.trim()) {
        params[numberParams.from] = Number(from);
      }
      if (to && to.trim()) {
        params[numberParams.to] = Number(to);
      }
    }
  } else if (type === 'date') {
    // Check for custom API parameter mapping first
    const customParams = columnConfig?.filterApiParams?.date;
    const dateParams = customParams || getDateFilterParams(columnKey);
    
    if (dateParams && items.length >= 2) {
      const start = items[0];
      const end = items[1];
      if (start && start.trim()) {
        // Convert MM-DD-YYYY to ISO format
        params[dateParams.start] = convertDateToISO(start);
      }
      if (end && end.trim()) {
        params[dateParams.end] = convertDateToISO(end);
      }
    }
  }
  
  return params;
}

/**
 * Converts MM-DD-YYYY date string to ISO format (YYYY-MM-DD)
 * @param dateStr - Date string in MM-DD-YYYY format
 * @returns ISO format date string (YYYY-MM-DD)
 */
function convertDateToISO(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    const [month, day, year] = parts;
    return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  }
  return dateStr; // Return as-is if format is unexpected
}

/**
 * Converts a params object to URLSearchParams
 * Handles arrays (joins with comma), numbers (converts to string), and other types
 *
 * @param params - Object with query parameters
 * @param options.repeatArrayKeys - Keys whose array values are emitted as **repeated**
 *   params (`?k=a&k=b`) instead of one comma-joined param. Required whenever a value can
 *   itself contain a comma — property addresses and entity names both do, and joining them
 *   makes the receiving route split one value into several that match nothing. Routes
 *   reading these keys must use `searchParams.getAll(key)`.
 * @returns URLSearchParams instance
 */
export function buildQueryParams(
  params?: Record<string, any>,
  options?: { repeatArrayKeys?: readonly string[] },
): URLSearchParams {
  const queryParams = new URLSearchParams();
  const repeatKeys = new Set(options?.repeatArrayKeys ?? []);

  if (params) {
    Object.keys(params).forEach(key => {
      const value = params[key];
      if (value !== undefined && value !== null && value !== '') {
        if (Array.isArray(value) && repeatKeys.has(key)) {
          value
            .filter((item) => item !== undefined && item !== null && item !== '')
            .forEach((item) => queryParams.append(key, String(item)));
          return;
        }
        let stringValue: string;
        if (Array.isArray(value)) {
          stringValue = value.join(',');
        } else if (typeof value === 'number') {
          stringValue = value.toString();
        } else if (typeof value === 'boolean') {
          stringValue = value.toString();
        } else {
          stringValue = String(value);
        }
        queryParams.append(key, stringValue);
      }
    });
  }

  return queryParams;
}

// ─── Allocation date helpers ─────────────────

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/**
 * Normalize a date to midnight local (date-only) for consistent day math.
 */
export function toDateOnly(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Number of full days between start and end (same formula as mapAllocationsVariables).
 * Uses date-only; end must be >= start for a positive result.
 */
export function getDaysBetween(start: Date, end: Date): number {
  const s = toDateOnly(start);
  const e = toDateOnly(end);
  if (e.getTime() < s.getTime()) return 0;
  return Math.floor((e.getTime() - s.getTime()) / MS_PER_DAY);
}

/** First day of month (month is 1-based). */
export function startOfMonth(year: number, month: number): Date {
  return new Date(year, month - 1, 1);
}

/** Last day of month (month is 1-based). */
export function endOfMonth(year: number, month: number): Date {
  return new Date(year, month, 0);
}

/**
 * Effective end date for an allocation: earliest of note maturity, inactive date, or asOf.
 */
export function getEffectiveEndDate(
  noteMaturityDate: string | null,
  inactiveDate: string | null,
  status: string | null,
  asOf: Date
): Date {
  const today = toDateOnly(asOf);
  let end = today;
  if (noteMaturityDate) {
    const mat = new Date(noteMaturityDate);
    const matDate = toDateOnly(mat);
    if (matDate.getTime() < end.getTime()) end = matDate;
  }
  if (status === AllocationStatusEnum.INACTIVE && inactiveDate) {
    const inact = new Date(inactiveDate);
    const inactDate = toDateOnly(inact);
    if (inactDate.getTime() < end.getTime()) end = inactDate;
  }
  return end;
}

// ─── UTC date helpers (server-parity with SQL CURRENT_DATE / date columns) ───────────────

/**
 * Parse YYYY-MM-DD as UTC date (matches server CURRENT_DATE semantics).
 */
export function parseUTCDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const parts = s.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3) return null;
  const [y, m, d] = parts;
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

/** Today in UTC (date only). */
export function todayUTC(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/** Number of full days between two UTC date-only Dates. Use with parseUTCDate / todayUTC. */
export function getDaysBetweenUTC(start: Date, end: Date): number {
  if (end.getTime() < start.getTime()) return 0;
  return Math.floor((end.getTime() - start.getTime()) / MS_PER_DAY);
}

/**
 * Effective end date in UTC: earliest of note maturity, inactive date, or asOf (UTC).
 */
export function getEffectiveEndDateUTC(
  noteMaturityDate: string | null | undefined,
  inactiveDate: string | null | undefined,
  status: string | null | undefined,
  asOf: Date
): Date {
  let end = new Date(asOf.getTime());
  if (noteMaturityDate) {
    const mat = parseUTCDate(noteMaturityDate);
    if (mat && mat.getTime() < end.getTime()) end = mat;
  }
  if (status === AllocationStatusEnum.INACTIVE && inactiveDate) {
    const inact = parseUTCDate(inactiveDate);
    if (inact && inact.getTime() < end.getTime()) end = inact;
  }
  return end;
}

/**
 * Remaining amount to be paid for an allocation.
 * Delegates to computeAllocationDistribution for the month-by-month walk.
 */
export function getRemainingAmountToBePaid(allocation: {
  allocation_amount: number;
  /** Original principal for a reallocated note; null/absent means use allocation_amount. */
  accrual_basis_amount?: number | null;
  /** Investor-level maturity, used when the allocation has no override. */
  investor_note_expiration_date?: string | null;
  interest_rate_percentage: number;
  /** Optional so existing callers compile; absent falls back to annual simple interest. */
  investment_type?: string | null;
  investment_date: string | null;
  note_maturity_date: string | null;
  status: string;
  inactive_date?: string | null;
  payment_term: string | null;
  transactions: { amount: number; transfer_date?: string | null; created_at?: string | null; type?: string | null }[];
}): number {
  return computeAllocationDistribution({
    ...allocation,
    investment_type: allocation.investment_type ?? null,
  }).amountDue;
}

/**
 * Map transaction list so amount is a number (for API responses).
 */
export function mapTransactionVariables(transactions: any[]): any[] {
  return (transactions ?? []).map((t: any) => ({ ...t, amount: Number(t.amount) }));
}

export function normalizePaymentTerm(term: string | null | undefined): string {
  if (!term) return "";
  return term.toLowerCase().trim();
}

export function isMonthlyPaymentTerm(term: string): boolean {
  return normalizePaymentTerm(term) === AllocationPaymentTermEnum.MONTHLY;
}

export function isAtMaturityPaymentTerm(term: string): boolean {
  return normalizePaymentTerm(term) === AllocationPaymentTermEnum.AT_MATURITY;
}

export function isAnnuallyPaymentTerm(term: string): boolean {
  return normalizePaymentTerm(term) === AllocationPaymentTermEnum.ANNUALLY;
}

/** Aligns with `role_module_permissions` columns and client `usePermissions`. */
export type ModulePermissionAction =
  | "can_view"
  | "can_create"
  | "can_edit"
  | "can_delete";

/** True if the user’s loaded `permissions` grant the given action on the module. */
export function hasModulePermission(
  permissions: ModulePermissions | undefined,
  moduleKey: ModuleKey,
  action: ModulePermissionAction,
): boolean {
  return permissions?.[moduleKey]?.[action] === true;
}

/**
 * Check if the user has an internal
 */
export function isInternal(user: any) {
  if (!user || !user.org_memberships) return false;
  
  return user.org_memberships.some((membership: any) => 
    Array.isArray(membership.org?.org_types) &&
    membership.org.org_types.includes('internal')
  );
}


/**
 * Check if the user is an internal admin
 */
export function isInternalAdmin(user: any) {
  if (!user || !user.org_memberships) return false;
  
  return user.org_memberships.some((membership: any) => 
    Array.isArray(membership.org?.org_types) &&
    membership.org.org_types.includes('internal') &&
    membership.role.key === RoleEnum.ADMIN
  );
}

/**
 * Single account allowed to use system admin tools (e.g. the CSV import, which wipes data).
 * Unset means nobody is.
 */
export const SYSTEM_ADMIN_EMAIL = (process.env.NEXT_PUBLIC_SYSTEM_ADMIN_EMAIL ?? "").trim().toLowerCase();

export function isSystemAdminEmail(email: string | null | undefined): boolean {
  if (!email || !SYSTEM_ADMIN_EMAIL) return false;
  return email.trim().toLowerCase() === SYSTEM_ADMIN_EMAIL;
}

/**
 * Check if the user is an internal admin
 */
export function isInternalUser(user: any) {
  if (!user || !user.org_memberships) return false;
  
  return user.org_memberships.some((membership: any) => 
    Array.isArray(membership.org?.org_types) &&
    membership.org.org_types.includes('internal') &&
    membership.role.key === RoleEnum.USER
  );
}

/**
 * Internal Project Manager, Realtor, or Marketing — compact dashboard only.
 * If the user has Admin, Management, Investment Admin, or User on an internal org, they get the full dashboard instead.
 */
export function isInternalLimitedDashboard(user: any) {
  if (!user?.org_memberships) return false;

  const internal = (user.org_memberships as any[]).filter(
    (m) =>
      Array.isArray(m.org?.org_types) && m.org.org_types.includes("internal"),
  );
  // if (
  //   internal.some((m) =>
  //     [RoleEnum.ADMIN, RoleEnum.MANAGEMENT, RoleEnum.INVESTMENT_ADMIN, RoleEnum.USER].includes(
  //       m.role?.key,
  //     ),
  //   )
  // ) {
  //   return false;
  // }
  return internal.some((m) =>
    [RoleEnum.PROJECT_MANAGER, RoleEnum.REALTOR, RoleEnum.MARKETING].includes(m.role?.key),
  );
}