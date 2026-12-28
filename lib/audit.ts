/**
 * Append-only audit log writer.
 *
 * Server-only: it takes an admin Supabase client and is called from route handlers. The
 * table is generic (`entity_type` + `entity_id` + a free-form `payload`) so the same log
 * can carry reallocations, closeouts, allocation edits and status changes.
 *
 * Not to be confused with `audit()` in `shared/api/run-route.ts`, which writes a request
 * line to stdout and persists nothing.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

/** Audited action names. Add rather than rename — old rows keep the old string. */
export enum AuditAction {
  ALLOCATION_REALLOCATED = "allocation.reallocated",
  ALLOCATION_REBASED = "allocation.rebased",
}

/** Entities an audit row can point at. */
export enum AuditEntityType {
  ALLOCATION = "allocation",
}

export interface AuditEventInput {
  actorUserId: string | null;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  payload: Record<string, unknown>;
}

/**
 * Writes one audit row.
 *
 * Deliberately **non-throwing**: an audit failure must not roll back or fail the action the
 * user just performed successfully. Failures are logged loudly instead, and the boolean
 * lets a caller report a partial success if it wants to.
 *
 * @returns true when the row was written.
 */
export async function writeAuditEvent(
  db: SupabaseClient,
  input: AuditEventInput,
): Promise<boolean> {
  const { error } = await db.from("audit_events").insert({
    actor_user_id: input.actorUserId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId,
    payload: input.payload,
  });

  if (error) {
    console.error("[audit] failed to write event", {
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      error: error.message,
    });
    return false;
  }
  return true;
}
