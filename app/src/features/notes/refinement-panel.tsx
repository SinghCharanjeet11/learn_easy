"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/lib/http";
import { notesApi, type NoteAISettings, type NoteRecord, type RefinementJob, type RefinementLevel } from "./api";
import type { NoteDraft } from "./drafts";

const wait = (milliseconds: number) => new Promise((resolve) => window.setTimeout(resolve, milliseconds));

export function RefinementPanel({
  draft,
  settings,
  contentEditedAt,
  onSettings,
  onAccepted,
}: {
  draft: NoteDraft;
  settings: NoteAISettings | null;
  contentEditedAt: number;
  onSettings: (settings: NoteAISettings) => void;
  onAccepted: (note: NoteRecord) => void;
}) {
  const [level, setLevel] = useState<RefinementLevel>("grammar");
  const [status, setStatus] = useState("");
  const [job, setJob] = useState<RefinementJob | null>(null);
  const [candidate, setCandidate] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const lastAuto = useRef(0);
  const synced = draft.noteId !== null && draft.syncState === "synced";

  const request = useCallback(
    async (chosen: RefinementLevel) => {
      if (draft.noteId === null) return;
      setBusy(true);
      setCandidate(null);
      setJob(null);
      setEditing(false);
      setStatus("queued");
      try {
        const created = await notesApi.refine(draft.noteId, draft.version, chosen);
        for (let attempt = 0; attempt < 60; attempt += 1) {
          const current = await notesApi.refinement(draft.noteId, created.id);
          setStatus(current.status.replaceAll("_", " "));
          if (current.status === "completed") {
            setJob(current);
            setCandidate(current.output ?? "");
            return;
          }
          if (current.status === "stale") {
            setStatus("stale · raw note changed; refine again");
            return;
          }
          if (current.status === "failed") throw new Error(current.error || "Refinement failed");
          await wait(Math.min(400 + attempt * 100, 2000));
        }
        setStatus("processing · check again later");
      } catch (reason) {
        setStatus(errorMessage(reason, "Refinement failed"));
      } finally {
        setBusy(false);
      }
    },
    [draft.noteId, draft.version],
  );

  useEffect(() => {
    if (!settings?.auto_refine_after_pause || !synced || !contentEditedAt || contentEditedAt === lastAuto.current) return;
    const timer = window.setTimeout(() => {
      lastAuto.current = contentEditedAt;
      void request("grammar");
    }, settings.pause_seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [contentEditedAt, request, settings, synced]);

  async function accept() {
    if (!job || candidate === null || draft.noteId === null) return;
    try {
      const note = await notesApi.acceptRefinement(draft.noteId, job.id, candidate === job.output ? undefined : candidate);
      onAccepted(note);
      setCandidate(null);
      setJob(null);
      setEditing(false);
      setStatus("accepted");
    } catch (reason) {
      setStatus(errorMessage(reason, "Could not accept the suggestion"));
      setCandidate(null);
      setJob(null);
    }
  }

  async function saveSettings(enabled: boolean, pauseSeconds = settings?.pause_seconds ?? 5) {
    try {
      onSettings(await notesApi.saveAISettings({ auto_refine_after_pause: enabled, pause_seconds: pauseSeconds }));
    } catch (reason) {
      setStatus(errorMessage(reason, "Could not save AI settings"));
    }
  }

  return (
    <>
      <section className="note-ai-tools" aria-label="AI note tools">
        <div className="refine-controls">
          <label>
            Refinement level
            <select value={level} onChange={(event) => setLevel(event.target.value as RefinementLevel)}>
              <option value="grammar">Grammar</option>
              <option value="organize">Organize</option>
              <option value="concise">Concise</option>
              <option value="detailed">Detailed</option>
            </select>
          </label>
          <button className="quiet-button" disabled={!synced || busy} onClick={() => void request(level)}>
            {busy ? "Refining…" : "Refine"}
          </button>
          <span className="ai-status-chip" role="status">
            {status || (synced ? "ready" : "waiting for autosave")}
          </span>
        </div>
        {settings && (
          <div className="auto-refine-setting">
            <label>
              <input type="checkbox" checked={settings.auto_refine_after_pause} onChange={(event) => void saveSettings(event.target.checked)} /> Auto-refine
              after pause
            </label>
            <label>
              Delay
              <select value={settings.pause_seconds} onChange={(event) => void saveSettings(settings.auto_refine_after_pause, Number(event.target.value))}>
                <option value={3}>3 seconds</option>
                <option value={5}>5 seconds</option>
                <option value={10}>10 seconds</option>
              </select>
            </label>
            <small>Raw autosave always stays on.</small>
          </div>
        )}
      </section>
      {candidate !== null && job && (
        <section className="refinement-review" aria-label="Refinement suggestion">
          <div>
            <span className="eyebrow">AI SUGGESTION</span>
            <span>
              Raw content stays unchanged; accepting saves this as the polished version.
              {job.mode === "live" && " This note was sent to the configured AI provider."}
            </span>
          </div>
          {editing ? (
            <textarea aria-label="Edit refinement suggestion" value={candidate} onChange={(event) => setCandidate(event.target.value)} rows={6} />
          ) : (
            <p>{candidate || "No changes were suggested for this note."}</p>
          )}
          <div className="refinement-actions">
            <button className="primary-button" onClick={() => void accept()}>
              Accept
            </button>
            <button className="quiet-button" onClick={() => setEditing((value) => !value)}>
              {editing ? "Finish editing" : "Edit"}
            </button>
            <button
              className="quiet-button danger-button"
              onClick={() => {
                setCandidate(null);
                setJob(null);
                setEditing(false);
                setStatus("rejected");
              }}
            >
              Reject
            </button>
          </div>
        </section>
      )}
    </>
  );
}
