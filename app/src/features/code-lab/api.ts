import type { components } from "@/types/api.gen";
import { LinkedListRunResponseSchema, type LinkedListRunResponse } from "./types";

export type LinkedListProgram = components["schemas"]["LinkedListRunRequest"];
const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export async function runLinkedList(program: LinkedListProgram): Promise<LinkedListRunResponse> {
  const csrf = document.cookie.split("; ").find((cookie) => cookie.startsWith("csrf_token="))?.split("=").slice(1).join("=") ?? "";
  const response = await fetch(`${baseUrl}/api/v1/code-lab/linked-list/run`, {
    method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(program),
  });
  if (!response.ok) throw new Error(`Code Lab request failed (${response.status})`);
  return LinkedListRunResponseSchema.parse(await response.json());
}
