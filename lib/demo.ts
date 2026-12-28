/**
 * Public demo mode. When on, the login page offers one-click personas and every write is
 * refused, so visitors can explore the whole app without changing it for each other.
 */

/** `NEXT_PUBLIC_` because the login page needs it too. It is a display flag, not a secret. */
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const DEMO_READ_ONLY_MESSAGE = "This is a read-only demo, so changes are not saved.";

/** Accounts created by prisma/seed.ts. */
export const DEMO_PERSONAS = {
  admin: { email: "admin@fernhollow.example", label: "Explore as admin" },
  investor: { email: "investor@fernhollow.example", label: "Explore as investor" },
} as const;

export type DemoPersona = keyof typeof DEMO_PERSONAS;

export function isDemoPersona(value: unknown): value is DemoPersona {
  return typeof value === "string" && Object.hasOwn(DEMO_PERSONAS, value);
}
