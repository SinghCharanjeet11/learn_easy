import { z } from "zod";

export const DiagramSpecSchema = z
  .object({
    type: z.enum(["flowchart", "mindmap", "concept_map", "architecture", "process", "timeline", "relationship"]),
    nodes: z
      .array(z.object({ id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), label: z.string().min(1).max(100) }))
      .min(2)
      .max(30),
    edges: z
      .array(
        z.object({ id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), source: z.string(), target: z.string(), label: z.string().max(100).nullable().optional() }),
      )
      .min(1)
      .max(60),
  })
  .superRefine((diagram, context) => {
    const ids = [...diagram.nodes.map((node) => node.id), ...diagram.edges.map((edge) => edge.id)];
    if (new Set(ids).size !== ids.length) context.addIssue({ code: "custom", message: "Node and edge IDs must be unique" });
    const nodeIds = new Set(diagram.nodes.map((node) => node.id));
    diagram.edges.forEach((edge, index) => {
      if (!nodeIds.has(edge.source) || !nodeIds.has(edge.target))
        context.addIssue({ code: "custom", path: ["edges", index], message: "Edge endpoint is missing" });
    });
  });
