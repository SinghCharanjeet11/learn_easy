import { http } from "@/lib/http";
import type { components } from "@/types/api.gen";

export type LearningHome = components["schemas"]["LearningHome"];
export type AssessmentCard = components["schemas"]["AssessmentCard"];
export type AssessmentResult = components["schemas"]["AssessmentResult"];
export type InterviewSession = components["schemas"]["InterviewSessionResponse"];
export type LearningSession = components["schemas"]["RecentLearningSession"];

export const learningApi = {
  home: () => http<LearningHome>("/api/v1/learning/home"),
  domains: () => http<string[]>("/api/v1/learning/domains"),
  recentSessions: () => http<LearningSession[]>("/api/v1/learning/interviews/recent"),
  interviews: () => http<LearningSession[]>("/api/v1/learning/interviews?limit=50"),
  interview: (sessionId: number) => http<InterviewSession>(`/api/v1/learning/interviews/${sessionId}`),
  assessments: () => http<AssessmentCard[]>("/api/v1/learning/assessments"),
  submit: (payload: components["schemas"]["EvidenceCreate"]) => http<AssessmentResult>("/api/v1/learning/evidence", { method: "POST", json: payload }),
  spatialAnswer: (target_region_id: string, chosen_region_id: string) =>
    http<AssessmentResult>("/api/v1/learning/spatial-answers", { method: "POST", json: { target_region_id, chosen_region_id } }),
  startInterview: (target_role: string, domains?: string[]) =>
    http<InterviewSession>("/api/v1/learning/interviews", { method: "POST", json: { target_role, domains: domains?.length ? domains : null } }),
  answerInterview: (sessionId: number, question_index: number, response: string) =>
    http<InterviewSession>(`/api/v1/learning/interviews/${sessionId}/answers`, { method: "POST", json: { question_index, response } }),
  misconception: (conceptId: string) =>
    http<components["schemas"]["MisconceptionFollowup"] | null>(`/api/v1/learning/misconceptions/${encodeURIComponent(conceptId)}`),
};
