import { http } from "@/lib/http";
import type { components } from "@/types/api.gen";

export type LearningResource = components["schemas"]["ResourceResponse"];
export type ResourceChunk = components["schemas"]["ResourceChunkResponse"];
export type RagAnswer = components["schemas"]["GroundedAnswerResponse"];
export type RagAnswerRequest = components["schemas"]["ResourceSearchRequest"];
export type ResourceSource = components["schemas"]["Body_upload_resource_api_v1_resources_upload_post"]["source_type"];
export type TextResourceSource = components["schemas"]["ResourceTextCreate"]["source_type"];
export type TutorContext = components["schemas"]["TutorContext"];
export type TutorSessionSummary = components["schemas"]["TutorSessionSummary"];
export type TutorSessionDetail = components["schemas"]["TutorSessionDetail"];
export type TutorMessage = components["schemas"]["TutorMessageResponse"];
export type TutorExchange = components["schemas"]["TutorExchange"];

const bound = (allowedMaxSeconds?: number | null) =>
  allowedMaxSeconds === null || allowedMaxSeconds === undefined ? "" : `?allowed_max_seconds=${allowedMaxSeconds}`;

export const ragApi = {
  list: () => http<LearningResource[]>("/api/v1/resources?limit=200"),
  get: (resourceId: number) => http<LearningResource>(`/api/v1/resources/${resourceId}`),
  chunks: (resourceId: number, allowedMaxSeconds?: number | null) => http<ResourceChunk[]>(`/api/v1/resources/${resourceId}/chunks${bound(allowedMaxSeconds)}`),
  upload: (file: File, sourceType: ResourceSource, title: string) => {
    const body = new FormData();
    body.set("file", file);
    body.set("source_type", sourceType);
    if (title.trim()) body.set("title", title.trim());
    return http<LearningResource>("/api/v1/resources/upload", { method: "POST", body });
  },
  createText: (payload: components["schemas"]["ResourceTextCreate"]) => http<LearningResource>("/api/v1/resources/text", { method: "POST", json: payload }),
  reindex: () => http<components["schemas"]["ReindexResponse"]>("/api/v1/resources/reindex", { method: "POST" }),
  remove: (resourceId: number) => http<void>(`/api/v1/resources/${resourceId}`, { method: "DELETE" }),
  answer: (payload: RagAnswerRequest) => http<RagAnswer>("/api/v1/resources/answer", { method: "POST", json: payload }),
};

export const tutorApi = {
  sessions: () => http<TutorSessionSummary[]>("/api/v1/tutor/sessions?limit=50"),
  session: (sessionId: number) => http<TutorSessionDetail>(`/api/v1/tutor/sessions/${sessionId}`),
  create: (context?: TutorContext, title?: string) =>
    http<TutorSessionSummary>("/api/v1/tutor/sessions", { method: "POST", json: { context: context ?? { kind: "none" }, title } }),
  remove: (sessionId: number) => http<void>(`/api/v1/tutor/sessions/${sessionId}`, { method: "DELETE" }),
  ask: (sessionId: number, text: string, allowedMaxSeconds: number | null) =>
    http<TutorExchange>(`/api/v1/tutor/sessions/${sessionId}/messages`, { method: "POST", json: { text, allowed_max_seconds: allowedMaxSeconds, top_k: 8 } }),
};
