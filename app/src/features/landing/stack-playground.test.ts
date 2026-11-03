import { describe, expect, it } from "vitest";

import { replayStack } from "@/features/code-lab/replay";
import { previewStack } from "./stack-playground";

describe("landing stack preview", () => {
  it("emits the Code Lab stack event shapes so the lab's replay and renderer can show it", () => {
    const events = previewStack("push 3, push 7, pop");
    expect(events.map((event) => event.type)).toEqual([
      "item_pushed",
      "pointer_assigned",
      "item_pushed",
      "pointer_assigned",
      "item_popped",
      "pointer_assigned",
    ]);
    expect(replayStack(events, events.length - 1)).toEqual({ items: [{ id: "s0", value: 3 }], top_id: "s0" });
  });

  it("stops at the first error and explains it", () => {
    const events = previewStack("push x, pop, pop, push y");
    expect(events.at(-1)).toMatchObject({ type: "error", payload: { message: "pop requires a non-empty stack" } });
    expect(previewStack("jump 4").at(-1)?.type).toBe("error");
  });
});
