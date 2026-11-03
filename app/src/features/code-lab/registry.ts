import { runLinkedList } from "./api";
import { LinkedListProgramSchema, type LinkedListRunResponse } from "./types";
import type { DataStructureModule } from "./types";

export const linkedListModule: DataStructureModule<{ ops: unknown[] }, LinkedListRunResponse> = {
  id: "linked-list", name: "Linked List", description: "Follow head, tail, and next pointers as deterministic operations run.",
  template: JSON.stringify({ ops: [
    { op_id: "create-1", op: "create", source_line: 3, values: [10, 20, 30] },
    { op_id: "insert-1", op: "insert", source_line: 8, value: 15, position: 1 },
    { op_id: "traverse-1", op: "traverse", source_line: 13 },
  ] }, null, 2),
  run: (program) => runLinkedList(LinkedListProgramSchema.parse(program)),
};

export const dataStructureModules: ReadonlyMap<string, DataStructureModule<{ ops: unknown[] }, LinkedListRunResponse>> = new Map([[linkedListModule.id, linkedListModule]]);
