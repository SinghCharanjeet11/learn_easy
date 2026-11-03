"use client";

import { useEffect, useId, useState } from "react";
import type { components } from "@/types/api.gen";
import { notesApi } from "./api";
import { DiagramSpecSchema } from "./diagrams";
import { useTheme } from "@/lib/theme";

type Spec = components["schemas"]["DiagramSpec"];
type Suggestion = components["schemas"]["DiagramSuggestion"];

export function NoteDiagramPanel({ noteId, content, disabled = false }: { noteId: number; content: string; disabled?: boolean }) {
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState("");
  const [svg, setSvg] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const renderId = useId().replaceAll(":", "");
  const theme = useTheme();

  useEffect(() => {
    let active = true;
    const source = suggestion?.mermaid;
    if (!source) return;
    void import("mermaid")
      .then(async ({ default: mermaid }) => {
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme === "dark" ? "dark" : "neutral", flowchart: { htmlLabels: false } });
        const rendered = await mermaid.render(`note-diagram-${renderId}`, source);
        if (active) setSvg(rendered.svg);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Diagram could not be rendered");
      });
    return () => {
      active = false;
    };
  }, [renderId, suggestion, theme]);

  async function generate(spec?: Spec) {
    setBusy(true);
    setError("");
    try {
      const next = await notesApi.diagram(noteId, spec);
      setSuggestion(next);
      setEditing(false);
      if (next.type === "none") setSvg("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Diagram request failed");
    } finally {
      setBusy(false);
    }
  }

  function startEdit() {
    if (suggestion?.spec) {
      setEditText(JSON.stringify(suggestion.spec, null, 2));
      setEditing(true);
    }
  }
  async function saveEdit() {
    try {
      const spec = DiagramSpecSchema.parse(JSON.parse(editText)) as Spec;
      if (spec.nodes.some((node) => !content.includes(node.label)) || spec.edges.some((edge) => edge.label && !content.includes(edge.label)))
        throw new Error("Every diagram label must come from this note.");
      await generate(spec);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Diagram spec is invalid");
    }
  }

  return (
    <section className="note-diagram-panel" aria-label="Diagram suggestion">
      <header>
        <div>
          <span className="eyebrow">DIAGRAM SUGGESTION</span>
          <p>Diagram labels are selected from your note; Mermaid is generated from a validated spec.</p>
          {disabled && <p>Wait for raw autosave before generating a diagram.</p>}
        </div>
        <button className="quiet-button" disabled={busy || disabled} onClick={() => void generate()}>
          {busy ? "Generating…" : suggestion ? "Regenerate" : "Suggest diagram"}
        </button>
      </header>
      {suggestion && <p className="diagram-reason">{suggestion.reason}</p>}
      {suggestion?.type === "diagram" && suggestion.mermaid && (
        <>
          {svg && <div className="mermaid-render" role="img" aria-label="Suggested concept diagram" dangerouslySetInnerHTML={{ __html: svg }} />}
          {suggestion.spec && (
            <details className="diagram-text-alternative">
              <summary>Read diagram as text</summary>
              <ol>
                {suggestion.spec.edges.map((edge) => {
                  const source = suggestion.spec?.nodes.find((node) => node.id === edge.source)?.label ?? edge.source;
                  const target = suggestion.spec?.nodes.find((node) => node.id === edge.target)?.label ?? edge.target;
                  return (
                    <li key={edge.id}>
                      {source}
                      {edge.label ? ` — ${edge.label} → ` : " → "}
                      {target}
                    </li>
                  );
                })}
              </ol>
            </details>
          )}
          {editing && (
            <div className="diagram-edit">
              <label>
                Edit validated diagram spec
                <textarea value={editText} onChange={(event) => setEditText(event.target.value)} rows={9} />
              </label>
              <button className="primary-button" onClick={() => void saveEdit()}>
                Apply edits
              </button>
              <button className="quiet-button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            </div>
          )}
          <div className="diagram-actions">
            <button className="quiet-button" onClick={startEdit}>
              Edit labels and links
            </button>
            <button
              className="quiet-button danger-button"
              onClick={() => {
                setSuggestion(null);
                setSvg("");
                setEditing(false);
              }}
            >
              Discard
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
