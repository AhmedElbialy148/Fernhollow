/** Shared by the read tools and the change tools. */
import { NextRequest } from "next/server";
import { z } from "zod";
import type { NextRouteHandler } from "@/shared/api/types";

/** Already validated by the tool's schema before it is used. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ToolArgs = Record<string, any>;
export type Query = Record<string, string | number | string[] | undefined>;

export interface ApiCall {
  handler: NextRouteHandler;
  /** Path under /api, for logs and URL parsing. */
  path: string;
  id?: string;
  query?: Query;
}

export const recordId = (of: string) => z.uuid().describe(`${of} id, taken from another tool's result`);
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)), "Not a real date")
  .describe("YYYY-MM-DD");

/** Run a GET route in process, as the signed-in user. */
export async function callApi({ handler, path, id, query = {} }: ApiCall): Promise<Response> {
  const url = new URL(`/api/${path}`, "http://assistant.internal");
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  // GET only: nothing the model does may change data.
  return handler(new NextRequest(url, { method: "GET" }), {
    params: Promise.resolve(id ? { id } : ({} as Record<string, string>)),
  });
}
