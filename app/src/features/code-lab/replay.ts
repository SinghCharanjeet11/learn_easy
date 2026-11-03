import type { LabEvent, ListState, QueueState, StackState } from "./types";

export const emptyListState = (): ListState => ({ nodes: [], head_id: null, tail_id: null, current_id: null, prev_id: null });
export const emptyStackState = (): StackState => ({ items: [], top_id: null });
export const emptyQueueState = (): QueueState => ({ items: [], front_id: null, rear_id: null });

type ItemValue = number | string;

/** Pure reducer: stepping backward recomputes from the event prefix. */
export function replay(events: readonly LabEvent[], upToSeq: number): ListState {
  const state = emptyListState();
  for (const event of events) {
    if (event.seq > upToSeq) break;
    const payload = event.payload;
    switch (event.type) {
      case "node_created":
        state.nodes.push({ id: String(payload.node_id), value: payload.value as ItemValue, next_id: null });
        break;
      case "pointer_assigned":
        if (["head", "tail", "current", "prev"].includes(String(payload.pointer))) {
          const key = `${String(payload.pointer)}_id` as "head_id" | "tail_id" | "current_id" | "prev_id";
          state[key] = (payload.node_id as string | null) ?? null;
        }
        break;
      case "edge_connected": {
        const from = state.nodes.find((node) => node.id === payload.from_id);
        if (from) from.next_id = String(payload.to_id);
        break;
      }
      case "edge_removed": {
        const from = state.nodes.find((node) => node.id === payload.from_id);
        if (from) from.next_id = null;
        break;
      }
      case "value_updated": {
        const node = state.nodes.find((item) => item.id === payload.node_id);
        if (node) node.value = payload.value as ItemValue;
        break;
      }
      case "node_removed":
        state.nodes = state.nodes.filter((node) => node.id !== payload.node_id);
        break;
    }
  }
  return state;
}

export function replayStack(events: readonly LabEvent[], upToSeq: number): StackState {
  const state = emptyStackState();
  for (const event of events) {
    if (event.seq > upToSeq) break;
    if (event.type === "item_pushed") state.items.push({ id: String(event.payload.node_id), value: event.payload.value as ItemValue });
    if (event.type === "item_popped") state.items = state.items.filter((item) => item.id !== event.payload.node_id);
    if (event.type === "pointer_assigned" && event.payload.pointer === "top") state.top_id = (event.payload.node_id as string | null) ?? null;
  }
  return state;
}

export function replayQueue(events: readonly LabEvent[], upToSeq: number): QueueState {
  const state = emptyQueueState();
  for (const event of events) {
    if (event.seq > upToSeq) break;
    if (event.type === "item_enqueued") state.items.push({ id: String(event.payload.node_id), value: event.payload.value as ItemValue });
    if (event.type === "item_dequeued") state.items = state.items.filter((item) => item.id !== event.payload.node_id);
    if (event.type === "pointer_assigned") {
      if (event.payload.pointer === "front") state.front_id = (event.payload.node_id as string | null) ?? null;
      if (event.payload.pointer === "rear") state.rear_id = (event.payload.node_id as string | null) ?? null;
    }
  }
  return state;
}
