import { http } from "@/lib/http";

import { LinkedListRunResponseSchema, QueueRunResponseSchema, StackRunResponseSchema, type LabRunSummary, type PredictionResult } from "./types";

export const codeLabApi = {
  runLinkedList: async (program: unknown) =>
    LinkedListRunResponseSchema.parse(await http("/api/v1/code-lab/linked-list/run", { method: "POST", json: program })),
  runStack: async (program: unknown) => StackRunResponseSchema.parse(await http("/api/v1/code-lab/stack/run", { method: "POST", json: program })),
  runQueue: async (program: unknown) => QueueRunResponseSchema.parse(await http("/api/v1/code-lab/queue/run", { method: "POST", json: program })),
  predict: (runId: number, seq: number, predictedType: string) =>
    http<PredictionResult>(`/api/v1/code-lab/runs/${runId}/predictions`, { method: "POST", json: { seq, predicted_type: predictedType } }),
  recentRuns: () => http<LabRunSummary[]>("/api/v1/code-lab/runs?limit=5"),
};
