import type { components } from "@/types/api.gen";

export type NoteRecord = components["schemas"]["NoteResponse"];
export type RecentNote = components["schemas"]["RecentNoteResponse"];
export type FolderRecord = components["schemas"]["FolderResponse"];
export type TagRecord = components["schemas"]["TagResponse"];
export type RefinementJob = components["schemas"]["RefinementJobResponse"];
export type TranscriptionJob = components["schemas"]["TranscriptionJobResponse"];
export type NoteAISettings = components["schemas"]["NoteAISettingsResponse"];
export type DiagramSuggestion = components["schemas"]["DiagramSuggestion"];

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

function csrfToken(): string {
  return document.cookie.split("; ").find((cookie) => cookie.startsWith("csrf_token="))?.split("=").slice(1).join("=") ?? "";
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init.method && init.method !== "GET" ? { "X-CSRF-Token": csrfToken() } : {}),
      ...init.headers,
    },
  });
  if (response.status === 204) return undefined as T;
  if (!response.ok) throw new Error(`Notes request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export const notesApi = {
  list: (query = "") => request<NoteRecord[]>(`/api/v1/notes${query ? `?q=${encodeURIComponent(query)}` : ""}`),
  recent: () => request<RecentNote[]>("/api/v1/notes/recent"),
  folders: () => request<FolderRecord[]>("/api/v1/folders"),
  tags: () => request<TagRecord[]>("/api/v1/tags"),
  create: (payload: components["schemas"]["NoteCreate"]) => request<NoteRecord>("/api/v1/notes", { method: "POST", body: JSON.stringify(payload) }),
  save: (id: number, version: number, payload: components["schemas"]["NoteUpdate"]) => request<NoteRecord>(`/api/v1/notes/${id}`, {
    method: "PATCH",
    headers: { "If-Match": `"${version}"` },
    body: JSON.stringify(payload),
  }),
  remove: (id: number, version: number) => request<void>(`/api/v1/notes/${id}`, {
    method: "DELETE",
    headers: { "If-Match": `"${version}"` },
  }),
  createFolder: (name: string) => request<FolderRecord>("/api/v1/folders", { method: "POST", body: JSON.stringify({ name }) }),
  createTag: (name: string) => request<TagRecord>("/api/v1/tags", { method: "POST", body: JSON.stringify({ name }) }),
  transcribe: (noteId: number, file: File) => { const body = new FormData(); body.set("file", file); return request<TranscriptionJob>(`/api/v1/notes/${noteId}/transcriptions`, { method: "POST", body }); },
  transcription: (noteId: number, jobId: number) => request<TranscriptionJob>(`/api/v1/notes/${noteId}/transcriptions/${jobId}`),
  refine: (noteId: number, inputVersion: number, level: "grammar" | "organize" | "concise" | "detailed") => request<RefinementJob>(`/api/v1/notes/${noteId}/refinements`, { method: "POST", body: JSON.stringify({ input_version: inputVersion, level }) }),
  refinement: (noteId: number, jobId: number) => request<RefinementJob>(`/api/v1/notes/${noteId}/refinements/${jobId}`),
  aiSettings: () => request<NoteAISettings>("/api/v1/notes/settings/ai"),
  saveAISettings: (payload: { auto_refine_after_pause: boolean; pause_seconds: number }) => request<NoteAISettings>("/api/v1/notes/settings/ai", { method: "PUT", body: JSON.stringify(payload) }),
  diagram: (noteId: number, editedSpec?: components["schemas"]["DiagramSpec"]) => request<DiagramSuggestion>(`/api/v1/notes/${noteId}/diagram`, { method: "POST", body: JSON.stringify(editedSpec ? { edited_spec: editedSpec } : {}) }),
};
