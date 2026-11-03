"use client";

import { useEffect, useState } from "react";

import { replay } from "@/features/code-lab/replay";
import type { LabEvent } from "@/features/code-lab/types";

/**
 * A real Linked List lab trace (create 3, 7 · insert 5 between them · reverse), replayed with the same
 * reducer the Code Lab uses. It sits in the headline where the word "it" would be.
 */
const e = (seq: number, type: string, payload: Record<string, unknown>): LabEvent => ({ seq, op_id: `op${seq}`, source_line: 1, type, payload });
const TRACE: LabEvent[] = [
  e(0, "node_created", { node_id: "n0", value: 3 }),
  e(1, "pointer_assigned", { pointer: "head", node_id: "n0" }),
  e(2, "node_created", { node_id: "n1", value: 7 }),
  e(3, "edge_connected", { from_id: "n0", to_id: "n1" }),
  e(4, "pointer_assigned", { pointer: "tail", node_id: "n1" }),
  e(5, "node_created", { node_id: "n2", value: 5 }),
  e(6, "edge_connected", { from_id: "n0", to_id: "n2" }),
  e(7, "edge_connected", { from_id: "n2", to_id: "n1" }),
  e(8, "edge_connected", { from_id: "n1", to_id: "n2" }),
  e(9, "edge_connected", { from_id: "n2", to_id: "n0" }),
  e(10, "edge_removed", { from_id: "n0", to_id: null }),
  e(11, "pointer_assigned", { pointer: "head", node_id: "n1" }),
  e(12, "pointer_assigned", { pointer: "tail", node_id: "n0" }),
];
// Frames worth pausing on: a pair, the insert, the reversed list.
const FRAMES = [4, 7, 12];

function ordered(seq: number) {
  const state = replay(TRACE, seq);
  const byId = new Map(state.nodes.map((node) => [node.id, node]));
  const result: typeof state.nodes = [];
  let id = state.head_id;
  while (id && byId.has(id) && !result.some((node) => node.id === id)) {
    const node = byId.get(id)!;
    result.push(node);
    id = node.next_id;
  }
  return { nodes: result, head: state.head_id, tail: state.tail_id };
}

export function HeroTrace() {
  const [frame, setFrame] = useState(FRAMES.length - 1);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setFrame((value) => (value + 1) % FRAMES.length), 1400);
    return () => window.clearInterval(timer);
  }, []);

  const { nodes, head, tail } = ordered(FRAMES[frame]);
  return (
    <span className="lp-trace" data-ui aria-hidden="true">
      {nodes.map((node, index) => (
        <span key={node.id} className="lp-trace-step">
          <span className={`lp-trace-node ${node.id === head ? "is-head" : ""} ${node.id === tail ? "is-tail" : ""}`} data-value={String(node.value)} />
          {index < nodes.length - 1 && <span className="lp-trace-arrow" />}
        </span>
      ))}
    </span>
  );
}
