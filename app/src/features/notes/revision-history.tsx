"use client";

import { History, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

import { errorMessage } from "@/lib/http";
import { notesApi, type NoteRecord, type NoteRevision } from "./api";

const SOURCE_LABEL = { raw: "Raw edit", ai: "Accepted AI suggestion", user: "Polished edit" } as const;

export function RevisionHistory({ noteId, version, onRestored }: { noteId: number; version: number; onRestored: (note: NoteRecord) => void }) {
  const [open, setOpen] = useState(false);
  const [revisions, setRevisions] = useState<NoteRevision[] | null>(null);
  const [selected, setSelected] = useState<NoteRevision | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let active = true;
    notesApi
      .revisions(noteId)
      .then((items) => {
        if (active) {
          setRevisions(items);
          setSelected(items[0] ?? null);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, "History is unavailable"));
      });
    return () => {
      active = false;
    };
  }, [noteId, open, version]);

  async function restore(revision: NoteRevision) {
    setError("");
    try {
      onRestored(await notesApi.restore(noteId, revision.version, version));
    } catch (reason) {
      setError(errorMessage(reason, "Could not restore this revision"));
    }
  }

  return (
    <section className="revision-history" aria-label="Revision history">
      <button className="quiet-button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <History size={14} aria-hidden="true" /> {open ? "Hide history" : "History"}
      </button>
      {open && (
        <div className="revision-panel">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {!revisions ? (
            <p className="notes-hint">Loading history…</p>
          ) : (
            <div className="revision-columns">
              <ol className="revision-list">
                {revisions.map((revision) => (
                  <li key={revision.id}>
                    <button aria-pressed={selected?.id === revision.id} onClick={() => setSelected(revision)}>
                      <strong>v{revision.version}</strong>
                      <span>{SOURCE_LABEL[revision.source]}</span>
                      <time dateTime={revision.created_at}>{new Date(revision.created_at).toLocaleString()}</time>
                    </button>
                  </li>
                ))}
              </ol>
              {selected && (
                <article className="revision-preview">
                  <h3>
                    v{selected.version} · {SOURCE_LABEL[selected.source]}
                  </h3>
                  <strong>{selected.title}</strong>
                  <pre>{selected.content}</pre>
                  {selected.version !== version && (
                    <button className="quiet-button" onClick={() => void restore(selected)}>
                      <RotateCcw size={14} aria-hidden="true" /> Restore as a new version
                    </button>
                  )}
                  <small>Restoring never rewrites history; it saves this text as version {version + 1}.</small>
                </article>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
