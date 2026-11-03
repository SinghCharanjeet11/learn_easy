import { describe, expect, it } from "vitest";

import { replay } from "./replay";
import type { CodeEvent } from "./types";

const trace: CodeEvent[] = [
  { seq: 0, op_id: "create", source_line: 1, type: "node_created", payload: { node_id: "n0", value: 4 } },
  { seq: 1, op_id: "create", source_line: 1, type: "pointer_assigned", payload: { pointer: "head", node_id: "n0" } },
  { seq: 2, op_id: "create", source_line: 1, type: "pointer_assigned", payload: { pointer: "tail", node_id: "n0" } },
  { seq: 3, op_id: "insert", source_line: 2, type: "node_created", payload: { node_id: "n1", value: 5 } },
  { seq: 4, op_id: "insert", source_line: 2, type: "edge_connected", payload: { from_id: "n0", to_id: "n1" } },
  { seq: 5, op_id: "insert", source_line: 2, type: "pointer_assigned", payload: { pointer: "tail", node_id: "n1" } },
];

describe("linked list event replay", () => {
  it("is deterministic for the same ordered trace", () => {
    expect(replay(trace, 5)).toEqual(replay(trace, 5));
  });
  it("supports backward and forward stepping by replaying the prefix", () => {
    const final = replay(trace, 5);
    const beforeInsert = replay(trace, 2);
    expect(beforeInsert.nodes).toHaveLength(1);
    expect(beforeInsert.tail_id).toBe("n0");
    expect(replay(trace, 5)).toEqual(final);
    expect(replay(trace, 4).nodes[0].next_id).toBe("n1");
  });
});
