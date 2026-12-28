import {
  AllocationInvestmentMethodEnum,
  AllocationInvestmentTypeEnum,
  AllocationPaymentTermEnum,
} from "@/lib/constants";

export type ParsedMembership = {
  interest_rate_percentage: number;
  investment_type: string;
  payment_term: string;
  investment_method: string;
};

/**
 * Map Positions CSV "Membership" cell to allocation fields.
 */
export function parseMembership(membershipRaw: string | undefined): ParsedMembership {
  const membership = (membershipRaw ?? "").trim();
  const lower = membership.toLowerCase();
  const pctMatch = membership.match(/(\d+(?:\.\d+)?)\s*%/);
  const rate = pctMatch ? Number.parseFloat(pctMatch[1]!) : 0;

  if (lower.includes("ownership") && lower.includes("contribution")) {
    return {
      interest_rate_percentage: rate,
      investment_type: AllocationInvestmentTypeEnum.PROFIT_SPLIT,
      payment_term: AllocationPaymentTermEnum.AT_MATURITY,
      investment_method: AllocationInvestmentMethodEnum.CASH,
    };
  }

  let payment_term = AllocationPaymentTermEnum.MONTHLY;
  if (lower.includes("month")) {
    payment_term = AllocationPaymentTermEnum.MONTHLY;
  } else if (lower.includes("annual") && !lower.includes("month")) {
    payment_term = AllocationPaymentTermEnum.ANNUALLY;
  }

  /**
   * Every rate AppFolio states is annual — the observed values are "15% Annualized",
   * "15% Annualized Distributed Monthly", "15% Annualized - Compounded", "12%/8%/17%
   * Annualized". The "Distributed Monthly" suffix is a *payout* schedule and is handled
   * by `payment_term` above, so it must not leak into the rate period here.
   *
   * This previously defaulted to MONTHLY_INTEREST, which was harmless while the column
   * was decorative but now would read 15% as 15% per month.
   */
  const investment_type = lower.includes("compound")
    ? AllocationInvestmentTypeEnum.COMPOUNDED_INTEREST
    : AllocationInvestmentTypeEnum.ANNUAL_INTEREST;

  return {
    interest_rate_percentage: rate,
    investment_type,
    payment_term,
    investment_method: AllocationInvestmentMethodEnum.CASH,
  };
}

export function parseOwnershipPercent(raw: string | undefined): number | null {
  if (raw == null || raw === "") return null;
  const m = String(raw).match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const n = Number.parseFloat(m[1]!);
  return Number.isFinite(n) ? n : null;
}
