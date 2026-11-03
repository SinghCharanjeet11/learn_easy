"use client";

import { useMemo, useState } from "react";

import { stackModule } from "@/features/code-lab/registry";
import { StackDiagram } from "@/features/code-lab/renderers";
import { replayStack } from "@/features/code-lab/replay";
import type { LabEvent } from "@/features/code-lab/types";

const EXAMPLES = ["push A, push B, peek", "push 1, push 2, push 3, pop", "push x, pop, pop"];
const MAX_OPS = 12;

/**
 * Turns a short stack program into the same event shapes the Code Lab's stack module emits, for a
 * preview in the browser. In the lab itself the server runs the program and judges every prediction.
 */
export function previewStack(program: string): LabEvent[] {
  const events: LabEvent[] = [];
  const items: { id: string; value: string | number }[] = [];
  let created = 0;
  const emit = (op: string, type: string, payload: Record<string, unknown>) => events.push({ seq: events.length, op_id: op, source_line: 1, type, payload });
  const parts = program
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, MAX_OPS);
  for (const [index, part] of parts.entries()) {
    const op = `op${index + 1}`;
    const [command, ...rest] = part.split(/\s+/);
    const raw = rest.join(" ").slice(0, 12);
    const value = /^-?\d+$/.test(raw) ? Number(raw) : raw;
    const name = command.toLowerCase();
    if (name === "push" && raw) {
      const item = { id: `s${created++}`, value };
      items.push(item);
      emit(op, "item_pushed", { node_id: item.id, value: item.value });
      emit(op, "pointer_assigned", { pointer: "top", node_id: item.id });
    } else if (name === "pop" || name === "peek") {
      const top = items.at(-1);
      if (!top) {
        emit(op, "error", { message: `${name} requires a non-empty stack` });
        break;
      }
      if (name === "pop") {
        items.pop();
        emit(op, "item_popped", { node_id: top.id, value: top.value });
        emit(op, "pointer_assigned", { pointer: "top", node_id: items.at(-1)?.id ?? null });
      } else emit(op, "peeked", { node_id: top.id, value: top.value });
    } else if (name === "is_empty") {
      emit(op, "empty_checked", { result: items.length === 0 });
    } else {
      emit(op, "error", { message: `“${part}” is not push, pop, peek or is_empty` });
      break;
    }
  }
  return events;
}

export function StackPlayground() {
  const [program, setProgram] = useState("push 3, push 7, pop");
  const events = useMemo(() => previewStack(program), [program]);
  const state = replayStack(events, events.length - 1);
  const steps = events.filter((event) => event.type !== "pointer_assigned").slice(-3);

  return (
    <div className="lp-play" data-ui>
      <label className="lp-visually-hidden" htmlFor="lp-program">
        A stack program to run
      </label>
      <input
        id="lp-program"
        className="lp-play-input"
        value={program}
        maxLength={80}
        spellCheck={false}
        autoComplete="off"
        onChange={(event) => setProgram(event.target.value)}
      />
      <div className="lp-play-answer" aria-live="polite">
        <div className="lp-play-stack">
          <StackDiagram state={state} />
        </div>
        <ol className="lp-play-steps">
          {steps.length ? (
            steps.map((event) => (
              <li key={event.seq} className={event.type === "error" ? "is-error" : ""}>
                {stackModule.explain(event)}
              </li>
            ))
          ) : (
            <li>Type push, pop or peek, separated by commas.</li>
          )}
        </ol>
      </div>
      <div className="lp-play-examples">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" onClick={() => setProgram(example)}>
            {example}
          </button>
        ))}
      </div>
    </div>
  );
}
