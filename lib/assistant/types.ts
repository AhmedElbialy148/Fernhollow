/** Shared by the chat endpoint and the chat panel. */

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export const MAX_QUESTION_CHARS = 2000;
export const MAX_ANSWER_CHARS = 12_000;
export const MAX_HISTORY_MESSAGES = 13;

/** One line of the newline-delimited JSON stream. */
export type AssistantEvent =
  | { type: "text"; text: string }
  /** The model started a tool; text sent before it was not the answer. */
  | { type: "tool"; label: string }
  | { type: "error"; message: string };
