import { z } from "zod";

import type { components } from "@/types/api.gen";

export const CodeEventSchema = z.object({
  seq: z.number().int().nonnegative(), op_id: z.string(), source_line: z.number().int().positive(),
  type: z.enum(["node_created", "pointer_assigned", "edge_connected", "edge_removed", "node_removed", "value_updated", "traversal_step", "search_found", "search_miss", "error"]),
  payload: z.record(z.string(), z.unknown()),
});
export const ListStateSchema = z.object({
  nodes: z.array(z.object({ id: z.string(), value: z.union([z.number(), z.string()]), next_id: z.string().nullable() })),
  head_id: z.string().nullable(), tail_id: z.string().nullable(), current_id: z.string().nullable(), prev_id: z.string().nullable(),
});
export const LinkedListRunResponseSchema = z.object({ events: z.array(CodeEventSchema), final_state: ListStateSchema, mode: z.literal("demo") });
export const OperationSchema = z.object({
  op_id: z.string().min(1).max(40), op: z.enum(["create", "insert", "delete", "traverse", "search", "reverse"]),
  source_line: z.number().int().min(1).max(500), values: z.array(z.union([z.number().int(), z.string().max(200)])).max(50).optional(),
  value: z.union([z.number().int(), z.string().max(200)]).optional(),
  position: z.union([z.number().int(), z.enum(["head", "tail"])]).optional(),
});
export const LinkedListProgramSchema = z.object({ ops: z.array(OperationSchema).min(1).max(100) });

export type CodeEvent = components["schemas"]["CodeEvent"];
export type ListState = components["schemas"]["ListState"];
export type LinkedListRunResponse = components["schemas"]["LinkedListRunResponse"];

export interface DataStructureModule<TProgram extends { ops: unknown[] } = { ops: unknown[] }, TResult = unknown> {
  id: string;
  name: string;
  description: string;
  template: string;
  run(program: TProgram): Promise<TResult>;
}
