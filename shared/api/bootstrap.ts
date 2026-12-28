/**
 * @file shared/api/bootstrap.ts
 * Wire the guard backends once at app boot. Imported by the root
 * `instrumentation.ts` so it runs before any route handler. Auth resolves via
 * the verified Supabase session (see `adapters/app-auth`); only auth +
 * logging are configured this pass (no rate-limit / idempotency yet).
 */
import { configureGuards } from "@/shared/api/config";
import { consoleLogger } from "@/shared/api/adapters/console-logger";
import { appAuth } from "@/shared/api/adapters/app-auth";

configureGuards({
  auth: appAuth(),
  logger: consoleLogger(),
});
