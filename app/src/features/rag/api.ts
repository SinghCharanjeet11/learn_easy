import type { components } from "@/types/api.gen";

export type LearningResource = components["schemas"]["ResourceResponse"];
export type RagAnswer = components["schemas"]["GroundedAnswerResponse"];
export type RagAnswerRequest = components["schemas"]["ResourceSearchRequest"];
export type ResourceSource = components["schemas"]["Body_upload_resource_api_v1_resources_upload_post"]["source_type"];

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

function csrfToken(): string {
  return document.cookie.split("; ").find((cookie) => cookie.startsWith("csrf_token="))?.split("=").slice(1).join("=") ?? "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(!(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(init.method && init.method !== "GET" ? { "X-CSRF-Token": csrfToken() } : {}),
      ...init.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) throw new Error(`Resource request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export const ragApi = {
  list: () => request<LearningResource[]>("/api/v1/resources"),
  upload: (file: File, sourceType: ResourceSource, title: string) => {
    const body = new FormData();
    body.set("file", file);
    body.set("source_type", sourceType);
    if (title.trim()) body.set("title", title.trim());
    return request<LearningResource>("/api/v1/resources/upload", { method: "POST", body });
  },
  remove: (resourceId: number) => request<void>(`/api/v1/resources/${resourceId}`, { method: "DELETE" }),
  answer: (payload: RagAnswerRequest) => request<RagAnswer>("/api/v1/resources/answer", { method: "POST", body: JSON.stringify(payload) }),
};
