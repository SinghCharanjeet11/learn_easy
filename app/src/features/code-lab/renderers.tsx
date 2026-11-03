"use client";

import { useMemo } from "react";

import type { ListState, QueueState, StackState } from "./types";

export function ListDiagram({ state }: { state: ListState }) {
  const ordered = useMemo(() => {
    const result: ListState["nodes"] = [];
    const byId = new Map(state.nodes.map((node) => [node.id, node]));
    let id = state.head_id;
    while (id && byId.has(id) && !result.some((node) => node.id === id)) {
      const node = byId.get(id)!;
      result.push(node);
      id = node.next_id;
    }
    // Nodes that exist but are not reachable from head yet (created before head is assigned, or cut off
    // mid-operation) are still drawn, after the chain, so the picture never hides a real node.
    for (const node of state.nodes) if (!result.some((item) => item.id === node.id)) result.push(node);
    return result;
  }, [state]);
  return (
    <svg
      className="list-diagram"
      role="img"
      aria-label={`Linked list: ${ordered.map((node) => String(node.value)).join(" → ") || "empty"}`}
      viewBox={`0 0 ${Math.max(500, ordered.length * 142 + 50)} 190`}
    >
      {ordered.map((node, index) => {
        const x = 35 + index * 142;
        return (
          <g key={node.id} className="list-node-group">
            <rect className={`list-node ${node.id === state.current_id ? "node-current" : ""}`} x={x} y="67" width="86" height="54" rx="9" />
            <text className="list-node-value" x={x + 43} y="100" textAnchor="middle">
              {String(node.value)}
            </text>
            <text className="list-node-id" x={x + 43} y="139" textAnchor="middle">
              {node.id}
            </text>
            {node.next_id !== null && node.next_id === ordered[index + 1]?.id && (
              <>
                <line className="list-edge" x1={x + 88} y1="94" x2={x + 128} y2="94" />
                <path className="list-arrow" d={`M ${x + 128} 89 l 8 5 -8 5`} />
              </>
            )}
            {node.id === state.head_id && (
              <text className="pointer-marker pointer-head" x={x + 43} y="46" textAnchor="middle">
                HEAD
              </text>
            )}
            {node.id === state.tail_id && (
              <text className="pointer-marker pointer-tail" x={x + 43} y="164" textAnchor="middle">
                TAIL
              </text>
            )}
            {node.id === state.current_id && (
              <text className="pointer-marker pointer-current" x={x + 43} y="30" textAnchor="middle">
                CURRENT
              </text>
            )}
            {node.id === state.prev_id && (
              <text className="pointer-marker pointer-prev" x={x + 43} y="181" textAnchor="middle">
                PREV
              </text>
            )}
          </g>
        );
      })}
      {!ordered.length && (
        <text className="diagram-empty" x="35" y="100">
          Empty list · head = null · tail = null
        </text>
      )}
    </svg>
  );
}

export function StackDiagram({ state }: { state: StackState }) {
  const height = Math.max(190, state.items.length * 46 + 60);
  return (
    <svg
      className="list-diagram"
      role="img"
      aria-label={`Stack from bottom to top: ${state.items.map((item) => String(item.value)).join(", ") || "empty"}`}
      viewBox={`0 0 500 ${height}`}
    >
      {state.items.map((item, index) => {
        const y = height - 50 - index * 46;
        return (
          <g key={item.id} className="list-node-group">
            <rect className={`list-node ${item.id === state.top_id ? "node-current" : ""}`} x="170" y={y} width="160" height="38" rx="8" />
            <text className="list-node-value" x="250" y={y + 25} textAnchor="middle">
              {String(item.value)}
            </text>
            <text className="list-node-id" x="350" y={y + 24}>
              {item.id}
            </text>
            {item.id === state.top_id && (
              <text className="pointer-marker pointer-head" x="160" y={y + 24} textAnchor="end">
                TOP →
              </text>
            )}
          </g>
        );
      })}
      {!state.items.length && (
        <text className="diagram-empty" x="35" y="100">
          Empty stack · top = null
        </text>
      )}
    </svg>
  );
}

export function QueueDiagram({ state }: { state: QueueState }) {
  return (
    <svg
      className="list-diagram"
      role="img"
      aria-label={`Queue from front to rear: ${state.items.map((item) => String(item.value)).join(", ") || "empty"}`}
      viewBox={`0 0 ${Math.max(500, state.items.length * 112 + 60)} 190`}
    >
      {state.items.map((item, index) => {
        const x = 35 + index * 112;
        return (
          <g key={item.id} className="list-node-group">
            <rect className="list-node" x={x} y="67" width="90" height="54" rx="9" />
            <text className="list-node-value" x={x + 45} y="100" textAnchor="middle">
              {String(item.value)}
            </text>
            <text className="list-node-id" x={x + 45} y="139" textAnchor="middle">
              {item.id}
            </text>
            {item.id === state.front_id && (
              <text className="pointer-marker pointer-head" x={x + 45} y="46" textAnchor="middle">
                FRONT
              </text>
            )}
            {item.id === state.rear_id && (
              <text className="pointer-marker pointer-tail" x={x + 45} y="164" textAnchor="middle">
                REAR
              </text>
            )}
          </g>
        );
      })}
      {!state.items.length && (
        <text className="diagram-empty" x="35" y="100">
          Empty queue · front = null · rear = null
        </text>
      )}
    </svg>
  );
}
