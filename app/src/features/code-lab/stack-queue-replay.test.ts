import { describe, expect, it } from "vitest";

import { replayQueue, replayStack } from "./replay";
import type { LabEvent } from "./types";

const e = (seq: number, type: string, payload: Record<string, unknown>): LabEvent => ({ seq, op_id: `op${seq}`, source_line: 1, type, payload });

describe("stack and queue replay", () => {
  it("rebuilds a stack from any event prefix (last in, first out)", () => {
    const trace = [
      e(0, "item_pushed", { node_id: "s0", value: 1 }),
      e(1, "pointer_assigned", { pointer: "top", node_id: "s0" }),
      e(2, "item_pushed", { node_id: "s1", value: 2 }),
      e(3, "pointer_assigned", { pointer: "top", node_id: "s1" }),
      e(4, "item_popped", { node_id: "s1", value: 2 }),
      e(5, "pointer_assigned", { pointer: "top", node_id: "s0" }),
    ];
    expect(replayStack(trace, 3)).toEqual({
      items: [
        { id: "s0", value: 1 },
        { id: "s1", value: 2 },
      ],
      top_id: "s1",
    });
    expect(replayStack(trace, 5)).toEqual({ items: [{ id: "s0", value: 1 }], top_id: "s0" });
  });

  it("rebuilds a queue with front and rear pointers (first in, first out)", () => {
    const trace = [
      e(0, "item_enqueued", { node_id: "q0", value: "a" }),
      e(1, "item_enqueued", { node_id: "q1", value: "b" }),
      e(2, "pointer_assigned", { pointer: "front", node_id: "q0" }),
      e(3, "pointer_assigned", { pointer: "rear", node_id: "q1" }),
      e(4, "item_dequeued", { node_id: "q0", value: "a" }),
      e(5, "pointer_assigned", { pointer: "front", node_id: "q1" }),
    ];
    expect(replayQueue(trace, 5)).toEqual({ items: [{ id: "q1", value: "b" }], front_id: "q1", rear_id: "q1" });
    expect(replayQueue(trace, 1).items).toHaveLength(2);
  });
});
