import type { components } from "@/types/api.gen";

export type LearningHome = components["schemas"]["LearningHome"];
export type AssessmentCard = components["schemas"]["AssessmentCard"];
export type AssessmentResult = components["schemas"]["AssessmentResult"];
export type InterviewSession = components["schemas"]["InterviewSessionResponse"];
export type LearningSession = components["schemas"]["RecentLearningSession"];

const baseUrl = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
function csrfToken() { return document.cookie.split("; ").find((cookie) => cookie.startsWith("csrf_token="))?.split("=").slice(1).join("=") ?? ""; }

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { ...init, credentials: "include", headers: { "Content-Type": "application/json", ...(init.method && init.method !== "GET" ? { "X-CSRF-Token": csrfToken() } : {}), ...init.headers } });
  if (!response.ok) throw new Error(`Learning request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export const learningApi = {
  home: () => request<LearningHome>("/api/v1/learning/home"),
  recentSessions: () => request<LearningSession[]>("/api/v1/learning/interviews/recent"),
  assessments: () => request<AssessmentCard[]>("/api/v1/learning/assessments"),
  submit: (payload: components["schemas"]["EvidenceCreate"]) => request<AssessmentResult>("/api/v1/learning/evidence", { method: "POST", body: JSON.stringify(payload) }),
  startInterview: (target_role: string) => request<InterviewSession>("/api/v1/learning/interviews", { method: "POST", body: JSON.stringify({ target_role }) }),
  answerInterview: (sessionId: number, question_index: number, response: string) => request<InterviewSession>(`/api/v1/learning/interviews/${sessionId}/answers`, { method: "POST", body: JSON.stringify({ question_index, response }) }),
  misconception: (conceptId: string) => request<components["schemas"]["MisconceptionFollowup"] | null>(`/api/v1/learning/misconceptions/${encodeURIComponent(conceptId)}`),
};
