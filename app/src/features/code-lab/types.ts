import type { ComponentType } from "react";
import { z } from "zod";

import type { components } from "@/types/api.gen";

const value = z.union([z.number().int(), z.string().max(200)]);
const eventBase = {
  seq: z.number().int().nonnegative(),
  op_id: z.string(),
  source_line: z.number().int().positive(),
  payload: z.record(z.string(), z.unknown()),
};

export const LINKED_LIST_EVENTS = [
  "node_created",
  "pointer_assigned",
  "edge_connected",
  "edge_removed",
  "node_removed",
  "value_updated",
  "traversal_step",
  "search_found",
  "search_miss",
  "error",
] as const;
export const STACK_EVENTS = ["item_pushed", "item_popped", "peeked", "empty_checked", "pointer_assigned", "error"] as const;
export const QUEUE_EVENTS = ["item_enqueued", "item_dequeued", "peeked", "empty_checked", "pointer_assigned", "error"] as const;

export const CodeEventSchema = z.object({ ...eventBase, type: z.enum(LINKED_LIST_EVENTS) });
export const ListStateSchema = z.object({
  nodes: z.array(z.object({ id: z.string(), value, next_id: z.string().nullable() })),
  head_id: z.string().nullable(),
  tail_id: z.string().nullable(),
  current_id: z.string().nullable(),
  prev_id: z.string().nullable(),
});
const mode = z.enum(["demo", "live"]);
export const LinkedListRunResponseSchema = z.object({ run_id: z.number().int(), events: z.array(CodeEventSchema), final_state: ListStateSchema, mode });
const items = z.array(z.object({ id: z.string(), value }));
export const StackRunResponseSchema = z.object({
  run_id: z.number().int(),
  events: z.array(z.object({ ...eventBase, type: z.enum(STACK_EVENTS) })),
  final_state: z.object({ items, top_id: z.string().nullable() }),
  mode,
});
export const QueueRunResponseSchema = z.object({
  run_id: z.number().int(),
  events: z.array(z.object({ ...eventBase, type: z.enum(QUEUE_EVENTS) })),
  final_state: z.object({ items, front_id: z.string().nullable(), rear_id: z.string().nullable() }),
  mode,
});

const opBase = { op_id: z.string().min(1).max(40), source_line: z.number().int().min(1).max(500) };
export const OperationSchema = z.object({
  ...opBase,
  op: z.enum(["create", "insert", "delete", "traverse", "search", "reverse"]),
  values: z.array(value).max(50).optional(),
  value: value.optional(),
  position: z.union([z.number().int(), z.enum(["head", "tail"])]).optional(),
});
export const LinkedListProgramSchema = z.object({ ops: z.array(OperationSchema).min(1).max(100) });
export const StackProgramSchema = z.object({
  ops: z
    .array(z.object({ ...opBase, op: z.enum(["push", "pop", "peek", "is_empty"]), value: value.optional() }))
    .min(1)
    .max(100),
});
export const QueueProgramSchema = z.object({
  ops: z
    .array(z.object({ ...opBase, op: z.enum(["enqueue", "dequeue", "peek", "is_empty"]), value: value.optional() }))
    .min(1)
    .max(100),
});

export type CodeEvent = components["schemas"]["CodeEvent"];
export type ListState = components["schemas"]["ListState"];
export type LinkedListRunResponse = components["schemas"]["LinkedListRunResponse"];
export type StackState = components["schemas"]["StackState"];
export type QueueState = components["schemas"]["QueueState"];
export type PredictionResult = components["schemas"]["PredictionResult"];
export type LabRunSummary = components["schemas"]["LabRunSummary"];

/** The module-independent shape every lab trace shares. */
export interface LabEvent {
  seq: number;
  op_id: string;
  source_line: number;
  type: string;
  payload: Record<string, unknown>;
}
export interface LabRun<TState> {
  run_id: number;
  events: LabEvent[];
  final_state: TState;
  mode: "demo" | "live";
}

export interface DataStructureModule<TState = unknown> {
  id: "linked-list" | "stack" | "queue";
  name: string;
  description: string;
  template: string;
  eventTypes: readonly string[];
  run(program: unknown): Promise<LabRun<TState>>;
  emptyState(): TState;
  replay(events: readonly LabEvent[], upToSeq: number): TState;
  explain(event: LabEvent): string;
  legend(state: TState): Array<[string, string]>;
  Renderer: ComponentType<{ state: TState }>;
}
