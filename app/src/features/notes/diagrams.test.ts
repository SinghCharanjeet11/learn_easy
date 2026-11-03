import { describe, expect, it } from "vitest";
import { DiagramSpecSchema } from "./diagrams";

const edge = { id: "e1", source: "nodeA", target: "nodeB" };
const nodes = [
  { id: "nodeA", label: "First concept" },
  { id: "nodeB", label: "Second concept" },
];

describe("DiagramSpec validation", () => {
  it("accepts a bounded, connected specification", () => {
    expect(DiagramSpecSchema.safeParse({ type: "flowchart", nodes, edges: [edge] }).success).toBe(true);
  });
  it("rejects dangling endpoints and duplicate node or edge ids", () => {
    expect(DiagramSpecSchema.safeParse({ type: "flowchart", nodes, edges: [{ ...edge, target: "missing" }] }).success).toBe(false);
    expect(DiagramSpecSchema.safeParse({ type: "flowchart", nodes: [{ ...nodes[0] }, { ...nodes[1], id: "nodeA" }], edges: [edge] }).success).toBe(false);
  });
  it("rejects unknown types and oversized node lists", () => {
    expect(DiagramSpecSchema.safeParse({ type: "unknown", nodes, edges: [edge] }).success).toBe(false);
    const tooMany = Array.from({ length: 31 }, (_, index) => ({ id: `node${index}`, label: "A node" }));
    expect(DiagramSpecSchema.safeParse({ type: "flowchart", nodes: tooMany, edges: [{ id: "edge1", source: "node0", target: "node1" }] }).success).toBe(false);
  });
  it("rejects oversized labels", () => {
    expect(DiagramSpecSchema.safeParse({ type: "flowchart", nodes: [{ id: "a", label: "x".repeat(101) }, nodes[1]], edges: [edge] }).success).toBe(false);
  });
});
