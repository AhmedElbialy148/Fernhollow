/** Shared by the chat endpoint and the chat panel. */

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** What became of the changes this answer proposed. */
  changes?: ChangeOutcome[];
}

/** One line of a confirmation card. `from` is the current value when something is edited. */
export interface ChangeDetail {
  label: string;
  from?: string;
  to: string;
}

/**
 * A change the assistant prepared. Nothing happens until the user confirms it, and then the
 * browser sends `request` to the same API route the app's own forms use.
 */
export interface ProposedChange {
  id: string;
  title: string;
  details: ChangeDetail[];
  /** Deletes something or cannot be undone. */
  isDestructive: boolean;
  request: { method: "POST" | "PUT" | "DELETE"; path: string; body?: Record<string, unknown> };
}

export const CHANGE_STATUSES = ["waiting", "saved", "failed", "cancelled"] as const;

export interface ChangeOutcome {
  title: string;
  status: (typeof CHANGE_STATUSES)[number];
  /** The saved record, so that a follow-up question can refer to it. */
  recordId?: string;
}

export const MAX_CHANGE_TITLE_CHARS = 300;
export const MAX_CHANGES_PER_ANSWER = 10;

export const MAX_QUESTION_CHARS = 2000;
export const MAX_ANSWER_CHARS = 12_000;
export const MAX_HISTORY_MESSAGES = 13;

/** One run of a graph node: a call to the model, or one tool. */
export interface TraceStep {
  id: string;
  kind: "model" | "tool";
  /** The tool's name, or "model". */
  name: string;
  label: string;
  /** "stopped" is set by the chat panel when a turn ends early. */
  status: "running" | "done" | "failed" | "stopped";
  ms?: number;
  input?: string;
  output?: string;
}

/** One line of the newline-delimited JSON stream. */
export type AssistantEvent =
  | { type: "text"; text: string }
  /** The model started a tool; text sent before it was not the answer. */
  | { type: "tool"; label: string }
  | { type: "change"; change: ProposedChange }
  /** Sent when a node starts, and again with the same id when it finishes. */
  | { type: "step"; step: TraceStep }
  | { type: "error"; message: string };
