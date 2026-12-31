/**
 * Public demo mode. When on, the login page offers one-click personas. Visitors can change
 * business data, which prisma/seed.ts restores daily, but not accounts or sign-in details,
 * which it does not fully restore.
 */

/** `NEXT_PUBLIC_` because the login page needs it too. It is a display flag, not a secret. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const DEMO_BLOCKED_MESSAGE = "This can't be changed in the demo. Accounts and sign-in details are locked.";

/** The investor persona's organization, as created by prisma/seed.ts. */
export const DEMO_INVESTOR_ORG_ID = "019c0000-0004-7000-8000-000000000190";

/** Accounts created by prisma/seed.ts. */
export const DEMO_PERSONAS = {
  admin: { email: "admin@fernhollow.example", label: "Explore as admin" },
  investor: { email: "investor@fernhollow.example", label: "Explore as investor" },
} as const;

export type DemoPersona = keyof typeof DEMO_PERSONAS;

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === "string" && Object.hasOwn(DEMO_PERSONAS, value);
}
