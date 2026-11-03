import type { CodeEvent, ListState } from "./types";

export const emptyListState = (): ListState => ({ nodes: [], head_id: null, tail_id: null, current_id: null, prev_id: null });

export function replay(events: readonly CodeEvent[], upToSeq: number): ListState {
  const state = emptyListState();
  for (const event of events) {
    if (event.seq > upToSeq) break;
    const payload = event.payload;
    switch (event.type) {
      case "node_created":
        state.nodes.push({ id: String(payload.node_id), value: payload.value as number | string, next_id: null });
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
        if (node) node.value = payload.value as number | string;
        break;
      }
      case "node_removed":
        state.nodes = state.nodes.filter((node) => node.id !== payload.node_id);
        break;
      case "traversal_step": case "search_found": case "search_miss": case "error":
        break;
    }
  }
  return state;
}
