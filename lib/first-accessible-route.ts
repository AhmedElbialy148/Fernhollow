import { ModuleKey } from "./constants";
import type { ModulePermissions } from "./types";

/** Nav order: first match wins (same idea as default landing after login). */
const ROUTE_BY_MODULE: { path: string; moduleKey: ModuleKey; pageName: string }[] = [
  { path: "/dashboard", moduleKey: ModuleKey.DASHBOARD, pageName: "Dashboard" },
  {
    path: "/portfolio-management/project-board",
    moduleKey: ModuleKey.PROJECT_BOARD,
    pageName: "Project Board",
  },
  { path: "/portfolio-management/investors", moduleKey: ModuleKey.INVESTORS, pageName: "Investors" },
  {
    path: "/financial-reports/monthly-distributions",
    moduleKey: ModuleKey.MONTHLY_DISTRIBUTIONS,
    pageName: "Monthly Distributions",
  },
  {
    path: "/financial-reports/note-expirations",
    moduleKey: ModuleKey.NOTE_EXPIRATIONS,
    pageName: "Note Expirations",
  },
  {
    path: "/financial-reports/newsletter-tracker",
    moduleKey: ModuleKey.NEWSLETTER_TRACKER,
    pageName: "Newsletter Tracker",
  },
  {
    path: "/admin-settings/configuration",
    moduleKey: ModuleKey.DROPDOWN_CONFIGURATION,
    pageName: "Configuration",
  },
  {
    path: "/admin-settings/user-management",
    moduleKey: ModuleKey.USER_MANAGEMENT,
    pageName: "User Management",
  },
];

export interface FirstAccessibleDestination {
  href: string;
  /** Short label for UI, e.g. "Dashboard", "Project Board". */
  pageName: string;
}

/**
 * First app route the user may view plus its display name, or Profile when no module grants view
 * (profile is not module-gated).
 */
export function getFirstAccessibleDestination(
  permissions: ModulePermissions,
): FirstAccessibleDestination {
  for (const { path, moduleKey, pageName } of ROUTE_BY_MODULE) {
    if (permissions[moduleKey]?.can_view) return { href: path, pageName };
  }
  return { href: "/profile", pageName: "Profile" };
}
