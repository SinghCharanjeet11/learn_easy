import { http, httpWithHeaders } from "@/lib/http";
import type { components } from "@/types/api.gen";

export type NoteRecord = components["schemas"]["NoteResponse"];
export type RecentNote = components["schemas"]["RecentNoteResponse"];
export type FolderRecord = components["schemas"]["FolderResponse"];
export type TagRecord = components["schemas"]["TagResponse"];
export type NoteRevision = components["schemas"]["NoteRevisionResponse"];
export type RefinementJob = components["schemas"]["RefinementJobResponse"];
export type TranscriptionJob = components["schemas"]["TranscriptionJobResponse"];
export type NoteAISettings = components["schemas"]["NoteAISettingsResponse"];
export type DiagramSuggestion = components["schemas"]["DiagramSuggestion"];
export type RefinementLevel = components["schemas"]["RefinementRequest"]["level"];

const ifMatch = (version: number) => ({ "If-Match": `"${version}"` });

export const notesApi = {
  list: async (query = "", limit = 200) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (query) params.set("q", query);
    return (await httpWithHeaders<NoteRecord[]>(`/api/v1/notes?${params}`)).data;
  },
  get: (id: number) => http<NoteRecord>(`/api/v1/notes/${id}`),
  recent: () => http<RecentNote[]>("/api/v1/notes/recent"),
  folders: () => http<FolderRecord[]>("/api/v1/folders"),
  tags: () => http<TagRecord[]>("/api/v1/tags"),
  create: (payload: components["schemas"]["NoteCreate"]) => http<NoteRecord>("/api/v1/notes", { method: "POST", json: payload }),
  save: (id: number, version: number, payload: components["schemas"]["NoteUpdate"]) =>
    http<NoteRecord>(`/api/v1/notes/${id}`, { method: "PATCH", headers: ifMatch(version), json: payload }),
  savePolished: (id: number, version: number, polished_content: string) =>
    http<NoteRecord>(`/api/v1/notes/${id}/polished`, { method: "PUT", headers: ifMatch(version), json: { polished_content } }),
  remove: (id: number, version: number) => http<void>(`/api/v1/notes/${id}`, { method: "DELETE", headers: ifMatch(version) }),
  revisions: (id: number) => http<NoteRevision[]>(`/api/v1/notes/${id}/revisions?limit=100`),
  restore: (id: number, revisionVersion: number, currentVersion: number) =>
    http<NoteRecord>(`/api/v1/notes/${id}/revisions/${revisionVersion}/restore`, { method: "POST", headers: ifMatch(currentVersion) }),
  createFolder: (name: string) => http<FolderRecord>("/api/v1/folders", { method: "POST", json: { name } }),
  renameFolder: (id: number, name: string) => http<FolderRecord>(`/api/v1/folders/${id}`, { method: "PATCH", json: { name } }),
  deleteFolder: (id: number) => http<void>(`/api/v1/folders/${id}`, { method: "DELETE" }),
  createTag: (name: string) => http<TagRecord>("/api/v1/tags", { method: "POST", json: { name } }),
  renameTag: (id: number, name: string) => http<TagRecord>(`/api/v1/tags/${id}`, { method: "PATCH", json: { name } }),
  deleteTag: (id: number) => http<void>(`/api/v1/tags/${id}`, { method: "DELETE" }),
  transcribe: (noteId: number, file: File) => {
    const body = new FormData();
    body.set("file", file);
    return http<TranscriptionJob>(`/api/v1/notes/${noteId}/transcriptions`, { method: "POST", body });
  },
  transcription: (noteId: number, jobId: number) => http<TranscriptionJob>(`/api/v1/notes/${noteId}/transcriptions/${jobId}`),
  refine: (noteId: number, inputVersion: number, level: RefinementLevel) =>
    http<RefinementJob>(`/api/v1/notes/${noteId}/refinements`, { method: "POST", json: { input_version: inputVersion, level } }),
  refinement: (noteId: number, jobId: number) => http<RefinementJob>(`/api/v1/notes/${noteId}/refinements/${jobId}`),
  acceptRefinement: (noteId: number, jobId: number, editedOutput?: string) =>
    http<NoteRecord>(`/api/v1/notes/${noteId}/refinements/${jobId}/accept`, {
      method: "POST",
      json: editedOutput === undefined ? {} : { edited_output: editedOutput },
    }),
  aiSettings: () => http<NoteAISettings>("/api/v1/notes/settings/ai"),
  saveAISettings: (payload: components["schemas"]["NoteAISettingsRequest"]) =>
    http<NoteAISettings>("/api/v1/notes/settings/ai", { method: "PUT", json: payload }),
  diagram: (noteId: number, editedSpec?: components["schemas"]["DiagramSpec"]) =>
    http<DiagramSuggestion>(`/api/v1/notes/${noteId}/diagram`, { method: "POST", json: editedSpec ? { edited_spec: editedSpec } : {} }),
};
