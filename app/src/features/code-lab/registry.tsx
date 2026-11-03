import { codeLabApi } from "./api";
import { ListDiagram, QueueDiagram, StackDiagram } from "./renderers";
import { emptyListState, emptyQueueState, emptyStackState, replay, replayQueue, replayStack } from "./replay";
import { LINKED_LIST_EVENTS, LinkedListProgramSchema, QUEUE_EVENTS, QueueProgramSchema, STACK_EVENTS, StackProgramSchema } from "./types";
import type { DataStructureModule, LabEvent, ListState, QueueState, StackState } from "./types";

const p = (event: LabEvent, key: string) => String(event.payload[key] ?? "null");

function explainCommon(event: LabEvent): string | null {
  if (event.type === "error") return `This operation cannot run: ${p(event, "message")}.`;
  if (event.type === "pointer_assigned") return `Move ${p(event, "pointer")} to ${event.payload.node_id ? p(event, "node_id") : "null"}.`;
  if (event.type === "peeked") return `Peek reads ${p(event, "value")} (${p(event, "node_id")}) without removing it.`;
  if (event.type === "empty_checked") return event.payload.result ? "The structure is empty." : "The structure is not empty.";
  return null;
}

const template = (ops: object[]) => JSON.stringify({ ops }, null, 2);

export const linkedListModule: DataStructureModule<ListState> = {
  id: "linked-list",
  name: "Linked List",
  description: "Follow head, tail, and next pointers as deterministic operations run.",
  template: template([
    { op_id: "create-1", op: "create", source_line: 3, values: [10, 20, 30] },
    { op_id: "insert-1", op: "insert", source_line: 8, value: 15, position: 1 },
    { op_id: "traverse-1", op: "traverse", source_line: 13 },
  ]),
  eventTypes: LINKED_LIST_EVENTS,
  run: (program) => codeLabApi.runLinkedList(LinkedListProgramSchema.parse(program)),
  emptyState: emptyListState,
  replay,
  explain(event) {
    const common = explainCommon(event);
    if (common) return common;
    switch (event.type) {
      case "node_created":
        return `Create node ${p(event, "node_id")} with value ${p(event, "value")}.`;
      case "edge_connected":
        return `Connect ${p(event, "from_id")} to ${p(event, "to_id")}.`;
      case "edge_removed":
        return `Remove the next link from ${p(event, "from_id")}.`;
      case "node_removed":
        return `Remove node ${p(event, "node_id")}.`;
      case "value_updated":
        return `Update node ${p(event, "node_id")} to ${p(event, "value")}.`;
      case "traversal_step":
        return `Visit ${p(event, "node_id")} (value ${p(event, "value")}).`;
      case "search_found":
        return `Found ${p(event, "value")} in ${p(event, "node_id")}.`;
      case "search_miss":
        return `No node contains ${p(event, "value")}.`;
    }
    return "Unknown event.";
  },
  legend: (state) => [
    ["head", state.head_id ?? "null"],
    ["tail", state.tail_id ?? "null"],
    ["current", state.current_id ?? "null"],
    ["prev", state.prev_id ?? "null"],
  ],
  Renderer: ListDiagram,
};

export const stackModule: DataStructureModule<StackState> = {
  id: "stack",
  name: "Stack",
  description: "Push and pop at the top: the last item in is the first out.",
  template: template([
    { op_id: "push-1", op: "push", source_line: 3, value: "A" },
    { op_id: "push-2", op: "push", source_line: 4, value: "B" },
    { op_id: "peek-1", op: "peek", source_line: 5 },
    { op_id: "pop-1", op: "pop", source_line: 6 },
  ]),
  eventTypes: STACK_EVENTS,
  run: (program) => codeLabApi.runStack(StackProgramSchema.parse(program)),
  emptyState: emptyStackState,
  replay: replayStack,
  explain(event) {
    const common = explainCommon(event);
    if (common) return common;
    if (event.type === "item_pushed") return `Push ${p(event, "value")} onto the top (${p(event, "node_id")}).`;
    if (event.type === "item_popped") return `Pop ${p(event, "value")} from the top (${p(event, "node_id")}).`;
    return "Unknown event.";
  },
  legend: (state) => [
    ["top", state.top_id ?? "null"],
    ["size", String(state.items.length)],
  ],
  Renderer: StackDiagram,
};

export const queueModule: DataStructureModule<QueueState> = {
  id: "queue",
  name: "Queue",
  description: "Enqueue at the rear and dequeue at the front: the first item in is the first out.",
  template: template([
    { op_id: "enqueue-1", op: "enqueue", source_line: 3, value: "A" },
    { op_id: "enqueue-2", op: "enqueue", source_line: 4, value: "B" },
    { op_id: "dequeue-1", op: "dequeue", source_line: 5 },
    { op_id: "empty-1", op: "is_empty", source_line: 6 },
  ]),
  eventTypes: QUEUE_EVENTS,
  run: (program) => codeLabApi.runQueue(QueueProgramSchema.parse(program)),
  emptyState: emptyQueueState,
  replay: replayQueue,
  explain(event) {
    const common = explainCommon(event);
    if (common) return common;
    if (event.type === "item_enqueued") return `Enqueue ${p(event, "value")} at the rear (${p(event, "node_id")}).`;
    if (event.type === "item_dequeued") return `Dequeue ${p(event, "value")} from the front (${p(event, "node_id")}).`;
    return "Unknown event.";
  },
  legend: (state) => [
    ["front", state.front_id ?? "null"],
    ["rear", state.rear_id ?? "null"],
    ["size", String(state.items.length)],
  ],
  Renderer: QueueDiagram,
};

/**
 * Each module keeps its own state type. The workspace only passes a module's own replay output back
 * into that module's renderer and legend, so the registry erases the state type.
 */
function erase<TState>(module: DataStructureModule<TState>): DataStructureModule<never> {
  return module as unknown as DataStructureModule<never>;
}

export const dataStructureModules: ReadonlyMap<string, DataStructureModule<never>> = new Map(
  [erase(linkedListModule), erase(stackModule), erase(queueModule)].map((module) => [module.id, module]),
);
