/**
 * Filter option display helpers for table column filters.
 * Supports badge-shaped cell values `{ label, bg?, fg? }` (same as grid cells) plus legacy strings/objects.
 */

import React from "react";
import { cn } from "@/lib/utils";

/** Matches colored badge cells in reports (e.g. newsletter company/property columns). */
export type FilterBadgeCellValue = {
  label: string;
  bg?: string | null;
  fg?: string | null;
};

export const DEFAULT_FILTER_BADGE_BG = "#96a6cf";
/** Theme token, not black: these render as plain text on the page background. */
export const DEFAULT_FILTER_BADGE_FG = "hsl(var(--foreground))";

export function isFilterBadgeCellValue(value: unknown): value is FilterBadgeCellValue {
  if (value === null || typeof value !== "object") return false;
  const o = value as Record<string, unknown>;
  return typeof o.label === "string";
}

function coerceFormattedToLabel(formatted: unknown): string | null {
  if (formatted === null || formatted === undefined) return null;
  if (typeof formatted === "string") return formatted;
  if (isFilterBadgeCellValue(formatted)) return formatted.label;
  if (typeof formatted === "object") {
    const o = formatted as Record<string, unknown>;
    if (typeof o.label === "string") return o.label;
  }
  return String(formatted);
}

/**
 * Stable string key for filter maps, pending selections, and search — never "[object Object]".
 */
export function getFilterOptionLabel(
  value: unknown,
  formatDisplayValue?: (value: unknown) => unknown
): string {
  if (value === null || value === undefined) return "";

  if (isFilterBadgeCellValue(value)) {
    return value.label;
  }

  if (formatDisplayValue) {
    const formatted = formatDisplayValue(value);
    const coerced = coerceFormattedToLabel(formatted);
    if (coerced !== null) return coerced;
  }

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.username === "string") return v.username;
    if (typeof v.name === "string") return v.name;
    if (typeof v.email === "string") return v.email;
    if (v.id !== undefined && v.id !== null) return String(v.id);
    try {
      return JSON.stringify(value);
    } catch {
      return "";
    }
  }

  return String(value);
}

function resolveBadgeForDisplay(
  rawValue: unknown,
  formatDisplayValue?: (value: unknown) => unknown
): FilterBadgeCellValue | null {
  if (isFilterBadgeCellValue(rawValue)) return rawValue;
  if (formatDisplayValue) {
    const out = formatDisplayValue(rawValue);
    if (isFilterBadgeCellValue(out)) return out;
  }
  return null;
}

export function FilterOptionBadgePill({
  value,
  className,
}: {
  value: FilterBadgeCellValue;
  className?: string;
}) {
  const bg = (value.bg && value.bg.trim()) || DEFAULT_FILTER_BADGE_BG;
  const fg = (value.fg && value.fg.trim()) || DEFAULT_FILTER_BADGE_FG;

  return (
    <span
      className={cn(
        "flex w-full min-w-0 max-w-full items-center rounded-full border border-foreground/10 px-2 py-0.5 text-xs font-medium",
        className
      )}
      style={{ backgroundColor: bg, color: fg }}
    >
      <span className="min-w-0 flex-1 truncate">{value.label}</span>
    </span>
  );
}

/**
 * Renders a colored pill when the raw (or formatted) value is a badge cell; otherwise plain text label.
 */
export function renderFilterOptionDisplay(
  rawValue: unknown,
  formatDisplayValue?: (value: unknown) => unknown
): React.ReactNode {
  const badge = resolveBadgeForDisplay(rawValue, formatDisplayValue);
  if (badge) {
    return <FilterOptionBadgePill value={badge} />;
  }
  const label = getFilterOptionLabel(rawValue, formatDisplayValue);
  return <span className="block min-w-0 truncate">{label}</span>;
}
