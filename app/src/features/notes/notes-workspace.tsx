"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { notesApi, type FolderRecord, type NoteRecord, type NoteAISettings, type TagRecord } from "@/features/notes/api";
import { persistBeforeSync, readDrafts, writeDraft, type NoteDraft } from "@/features/notes/drafts";
import { NoteDiagramPanel } from "@/features/notes/note-diagram-panel";
import { VoiceCapture } from "@/features/notes/voice-capture";

function draftFromNote(note: NoteRecord): NoteDraft {
  return {
    localId: `note-${note.id}`, noteId: note.id, version: note.version, title: note.title, content: note.content,
    polishedContent: note.polished_content, folderId: note.folder_id, tagIds: note.tags.map((tag) => tag.id),
    isPinned: note.is_pinned, isFavorite: note.is_favorite, courseId: note.course_id, lessonId: note.lesson_id,
    timestampSeconds: note.timestamp_seconds, codeLocation: note.code_location, conceptId: note.concept_id,
    updatedAt: note.updated_at, syncState: "synced",
  };
}

function draftPayload(draft: NoteDraft) {
  return {
    title: draft.title, content: draft.content, polished_content: draft.polishedContent, folder_id: draft.folderId,
    tag_ids: draft.tagIds, is_pinned: draft.isPinned, is_favorite: draft.isFavorite, course_id: draft.courseId,
    lesson_id: draft.lessonId, timestamp_seconds: draft.timestampSeconds, code_location: draft.codeLocation,
    concept_id: draft.conceptId,
  };
}

function createDraft(): NoteDraft {
  return {
    localId: `local-${crypto.randomUUID()}`, noteId: null, version: 0, title: "Untitled note", content: "",
    polishedContent: null, folderId: null, tagIds: [], isPinned: false, isFavorite: false, courseId: null,
    lessonId: null, timestampSeconds: null, codeLocation: null, conceptId: null,
    updatedAt: new Date().toISOString(), syncState: "pending",
  };
}

export function NotesWorkspace() {
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [drafts, setDrafts] = useState<NoteDraft[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [folderFilter, setFolderFilter] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"raw" | "polished">("raw");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [newTag, setNewTag] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [aiSettings, setAISettings] = useState<NoteAISettings | null>(null);
  const [refinementLevel, setRefinementLevel] = useState<"grammar" | "organize" | "concise" | "detailed">("grammar");
  const [refinementStatus, setRefinementStatus] = useState("");
  const [refinementOutput, setRefinementOutput] = useState<string | null>(null);
  const [candidateVersion, setCandidateVersion] = useState<number | null>(null);
  const [editingCandidate, setEditingCandidate] = useState(false);
  const [showDiff, setShowDiff] = useState(false);
  const [refining, setRefining] = useState(false);
  const autoRefinePending = useRef(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const currentDraftRef = useRef<NoteDraft | null>(null);
  const inFlight = useRef(new Set<string>());

  const activeDraft = drafts.find((draft) => draft.localId === activeId) ?? null;
  useEffect(() => { currentDraftRef.current = activeDraft; }, [activeDraft]);

  const mergeServerNotes = useCallback((records: NoteRecord[], local: NoteDraft[]) => {
    const next = [...local];
    for (const record of records) {
      const matching = next.findIndex((draft) => draft.noteId === record.id);
      if (matching < 0) next.push(draftFromNote(record));
    }
    next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    setDrafts(next);
    setActiveId((previous) => previous ?? next[0]?.localId ?? null);
  }, []);

  const refresh = useCallback(async (search = "") => {
    const local = readDrafts().map((draft) => draft.syncState === "synced" ? draft : { ...draft, syncState: "pending" as const });
    setDrafts(local);
    try {
      const [records, folderRecords, tagRecords, preferences] = await Promise.all([notesApi.list(search), notesApi.folders(), notesApi.tags(), notesApi.aiSettings()]);
      setFolders(folderRecords);
      setTags(tagRecords);
      setAISettings(preferences);
      mergeServerNotes(records, local);
      setError(null);
    } catch (loadError) {
      setDrafts(local);
      setActiveId((previous) => previous ?? local[0]?.localId ?? null);
      setError(loadError instanceof Error ? loadError.message : "Notes are currently unavailable");
    } finally {
      setLoading(false);
    }
  }, [mergeServerNotes]);

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const updateDraft = useCallback((changes: Partial<NoteDraft>) => {
    const current = currentDraftRef.current;
    if (!current) return;
    const updated: NoteDraft = { ...current, ...changes, updatedAt: new Date().toISOString(), syncState: "pending" };
    if (Object.hasOwn(changes, "content")) autoRefinePending.current = true;
    writeDraft(updated);
    currentDraftRef.current = updated;
    setDrafts((existing) => existing.map((draft) => draft.localId === updated.localId ? updated : draft)
      .sort((left, right) => Number(right.isPinned) - Number(left.isPinned) || Date.parse(right.updatedAt) - Date.parse(left.updatedAt)));
  }, []);

  const requestRefinement = useCallback(async (draft: NoteDraft, level = refinementLevel) => {
    if (!draft.noteId || !draft.version) return;
    setRefining(true); setRefinementOutput(null); setCandidateVersion(null); setRefinementStatus("queued");
    try {
      const created = await notesApi.refine(draft.noteId, draft.version, level);
      setRefinementStatus(`${created.mode} · ${created.status}`);
      for (let attempt = 0; attempt < 45; attempt += 1) {
        const job = await notesApi.refinement(draft.noteId, created.id);
        setRefinementStatus(`${job.mode} · ${job.status}`);
        if (job.status === "completed") { setRefinementOutput(job.output ?? ""); setCandidateVersion(job.input_version); return; }
        if (job.status === "stale") { setRefinementStatus("stale · raw note changed; run Refine again"); return; }
        if (job.status === "failed") throw new Error(job.error || "Refinement failed");
        await new Promise((resolve) => window.setTimeout(resolve, 400));
      }
      setRefinementStatus("processing · check again later");
    } catch (reason) { setRefinementStatus(reason instanceof Error ? reason.message : "Refinement failed"); }
    finally { setRefining(false); }
  }, [refinementLevel]);

  useEffect(() => {
    if (!autoRefinePending.current || !aiSettings?.auto_refine_after_pause || !activeDraft?.noteId || activeDraft.syncState !== "synced") return;
    autoRefinePending.current = false;
    const timer = window.setTimeout(() => void requestRefinement(activeDraft, "grammar"), aiSettings.pause_seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [activeDraft, aiSettings, requestRefinement]);

  const syncDraft = useCallback(async (draft: NoteDraft) => {
    if (inFlight.current.has(draft.localId)) return;
    inFlight.current.add(draft.localId);
    setSyncing(true);
    const payload = draftPayload(draft);
    try {
      const saved = await persistBeforeSync(draft, (pending) => pending.noteId === null
        ? notesApi.create(payload)
        : notesApi.save(pending.noteId, pending.version, { ...payload, base_version: pending.version }));
      const latest = currentDraftRef.current;
      const matchesSavedContent = latest?.localId === draft.localId && JSON.stringify(draftPayload(latest)) === JSON.stringify(payload);
      if (latest?.localId === draft.localId) {
        const updated = { ...latest, noteId: saved.id, version: saved.version, updatedAt: saved.updated_at, syncState: matchesSavedContent ? "synced" as const : "pending" as const };
        writeDraft(updated);
        currentDraftRef.current = updated;
        setDrafts((existing) => existing.map((item) => item.localId === updated.localId ? updated : item));
      }
      setError(null);
    } catch (syncError) {
      const latest = currentDraftRef.current;
      if (latest?.localId === draft.localId) {
        const failed = { ...latest, syncState: "failed" as const };
        writeDraft(failed);
        currentDraftRef.current = failed;
        setDrafts((existing) => existing.map((item) => item.localId === failed.localId ? failed : item));
      }
      setError(syncError instanceof Error ? syncError.message : "Draft saved locally; server sync failed");
    } finally {
      inFlight.current.delete(draft.localId);
      setSyncing(inFlight.current.size > 0);
    }
  }, []);

  useEffect(() => {
    if (!activeDraft || activeDraft.syncState !== "pending") return;
    const timer = window.setTimeout(() => void syncDraft(activeDraft), 650);
    return () => window.clearTimeout(timer);
  }, [activeDraft, syncDraft]);

  useEffect(() => {
    function onOnline() {
      const current = currentDraftRef.current;
      if (current?.syncState === "failed") updateDraft({ syncState: "pending" });
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [updateDraft]);

  const createNewNote = useCallback(() => {
    const draft = createDraft();
    writeDraft(draft);
    currentDraftRef.current = draft;
    setDrafts((existing) => [draft, ...existing]);
    setActiveId(draft.localId);
    setMode("raw");
  }, []);

  useEffect(() => {
    function onShortcut(event: globalThis.KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "n") { event.preventDefault(); createNewNote(); }
      if (event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
      if (event.key.toLowerCase() === "s") { event.preventDefault(); if (activeDraft) updateDraft({ syncState: "pending" }); }
    }
    function onToggle(event: globalThis.KeyboardEvent) {
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "p") { event.preventDefault(); setMode((value) => value === "raw" ? "polished" : "raw"); }
    }
    window.addEventListener("keydown", onShortcut);
    window.addEventListener("keydown", onToggle);
    return () => { window.removeEventListener("keydown", onShortcut); window.removeEventListener("keydown", onToggle); };
  }, [activeDraft, createNewNote, updateDraft]);

  const visibleDrafts = useMemo(() => drafts.filter((draft) => {
    const text = `${draft.title} ${draft.content} ${draft.polishedContent ?? ""}`.toLowerCase();
    const matchesSearch = !query || text.includes(query.toLowerCase()) || draft.tagIds.some((id) => tags.find((tag) => tag.id === id)?.name.toLowerCase().includes(query.toLowerCase()));
    return matchesSearch && (folderFilter === null || draft.folderId === folderFilter);
  }), [drafts, folderFilter, query, tags]);

  async function searchNotes(value: string) {
    setQuery(value);
    if (!value.trim()) { void refresh(); return; }
    try {
      const results = await notesApi.list(value);
      mergeServerNotes(results, readDrafts());
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : "Search is unavailable");
    }
  }

  async function removeActiveNote() {
    if (!activeDraft) return;
    try {
      if (activeDraft.noteId !== null) await notesApi.remove(activeDraft.noteId, activeDraft.version);
      const remaining = drafts.filter((draft) => draft.localId !== activeDraft.localId);
      localStorage.setItem("learneasy.quick-notes.drafts.v1", JSON.stringify(remaining));
      setDrafts(remaining);
      setActiveId(remaining[0]?.localId ?? null);
      currentDraftRef.current = remaining[0] ?? null;
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not delete note");
    }
  }

  async function addFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolder.trim()) return;
    try {
      const folder = await notesApi.createFolder(newFolder.trim());
      setFolders((existing) => [...existing, folder].sort((a, b) => a.name.localeCompare(b.name)));
      setNewFolder("");
    } catch (folderError) { setError(folderError instanceof Error ? folderError.message : "Could not create folder"); }
  }

  async function addTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newTag.trim()) return;
    try {
      const tag = await notesApi.createTag(newTag.trim());
      setTags((existing) => [...existing, tag].sort((a, b) => a.name.localeCompare(b.name)));
      updateDraft({ tagIds: [...(activeDraft?.tagIds ?? []), tag.id] });
      setNewTag("");
    } catch (tagError) { setError(tagError instanceof Error ? tagError.message : "Could not create tag"); }
  }

  async function saveAutoRefine(enabled: boolean, pauseSeconds = aiSettings?.pause_seconds ?? 5) {
    if (!aiSettings) return;
    if (!enabled) autoRefinePending.current = false;
    try { setAISettings(await notesApi.saveAISettings({ auto_refine_after_pause: enabled, pause_seconds: pauseSeconds })); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not save AI settings"); }
  }

  function appendTranscript(transcript: string) {
    const current = currentDraftRef.current;
    if (!current) return;
    updateDraft({ content: `${current.content}${current.content.endsWith("\n") || !current.content ? "" : "\n\n"}${transcript}` });
    setMode("raw");
  }

  function acceptRefinement() {
    if (refinementOutput === null) return;
    if (!activeDraft || activeDraft.syncState !== "synced" || activeDraft.version !== candidateVersion) {
      setRefinementStatus("stale · raw note changed; run Refine again"); setRefinementOutput(null); setCandidateVersion(null); return;
    }
    updateDraft({ polishedContent: refinementOutput });
    setMode("polished"); setRefinementOutput(null); setCandidateVersion(null); setEditingCandidate(false);
  }

  function selectNote(draft: NoteDraft) {
    currentDraftRef.current = draft;
    setActiveId(draft.localId);
    setMode("raw");
  }

  function searchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setQuery(""); searchRef.current?.blur(); }
  }

  return (
    <AppShell>
      <div className="notes-workspace">
        <aside className="notes-rail" aria-label="Notes library">
          <div className="notes-rail-heading"><div><span className="eyebrow">QUICK NOTES</span><h1>Your notebook</h1></div><button className="icon-button" aria-label="Create a new note" onClick={createNewNote}>＋</button></div>
          <label className="notes-search"><span aria-hidden="true">⌕</span><input ref={searchRef} value={query} onChange={(event) => void searchNotes(event.target.value)} onKeyDown={searchKeyDown} placeholder="Search notes…" aria-label="Search notes" /><kbd>Ctrl K</kbd></label>
          <div className="notes-section-label">{folderFilter === null ? "RECENT NOTES" : folders.find((folder) => folder.id === folderFilter)?.name.toUpperCase()}</div>
          {folderFilter !== null && <button className="folder-item" onClick={() => setFolderFilter(null)}>← All notes</button>}
          <div className="recent-notes">
            {visibleDrafts.map((draft) => <button key={draft.localId} onClick={() => selectNote(draft)} className={`recent-note ${activeId === draft.localId ? "recent-note-active" : ""}`}>
              <span className="recent-note-title">{draft.isPinned && <span aria-label="Pinned">◆ </span>}{draft.title || "Untitled note"}</span>
              <span className="recent-note-preview">{draft.content.slice(0, 72) || "No content yet"}</span>
              <span className="recent-note-date">{new Date(draft.updatedAt).toLocaleDateString()}</span>
            </button>)}
            {!visibleDrafts.length && <p className="notes-hint">{query ? "No matching notes." : "Your recent notes will appear here."}</p>}
          </div>
          <div className="notes-section-label">FOLDERS</div>
          <div className="folder-list">{folders.map((folder) => <button key={folder.id} className="folder-item" aria-pressed={folderFilter === folder.id} onClick={() => setFolderFilter(folder.id)}><span>▱</span>{folder.name}</button>)}</div>
          <form className="inline-create" onSubmit={addFolder}><input value={newFolder} onChange={(event) => setNewFolder(event.target.value)} placeholder="New folder" aria-label="New folder name" /><button aria-label="Add folder">＋</button></form>
          <div className="notes-rail-bottom"><span className="demo-badge">DEMO MODE · RAW AUTOSAVE ON</span><span>Ctrl/⌘ N new · Ctrl/⌘ S save</span></div>
        </aside>

        <section className="note-editor" aria-label="Note editor">
          {loading && !activeDraft ? <LoadingState label="Loading your notes" /> : activeDraft ? <>
            <header className="editor-toolbar">
              <div className="sync-status" role="status"><span className={`sync-dot sync-${syncing ? "saving" : activeDraft.syncState}`} />{syncing ? "Saving…" : activeDraft.syncState === "synced" ? "All changes saved" : activeDraft.syncState === "failed" ? "Saved on this device · sync paused" : activeDraft.noteId ? "Changes waiting to sync" : "Local draft · creating note"}</div>
              <div className="editor-actions">
                {activeDraft.syncState === "failed" && <button className="quiet-button" onClick={() => updateDraft({ syncState: "pending" })}>Retry sync</button>}
                <button className={`quiet-button ${activeDraft.isPinned ? "quiet-selected" : ""}`} aria-pressed={activeDraft.isPinned} onClick={() => updateDraft({ isPinned: !activeDraft.isPinned })}>Pin</button>
                <button className={`quiet-button ${activeDraft.isFavorite ? "quiet-selected" : ""}`} aria-pressed={activeDraft.isFavorite} onClick={() => updateDraft({ isFavorite: !activeDraft.isFavorite })}>Favorite</button>
                <button className="quiet-button danger-button" onClick={() => void removeActiveNote()}>Delete</button>
              </div>
            </header>
            <div className="editor-meta"><span>RAW NOTES ARE PRESERVED AS REVISION HISTORY</span><span>{activeDraft.version ? `VERSION ${activeDraft.version}` : "NOT SYNCED"}</span></div>
            <input className="note-title-input" aria-label="Note title" value={activeDraft.title} onChange={(event) => updateDraft({ title: event.target.value })} placeholder="Untitled note" />
            <div className="note-properties">
              <label>Folder<select aria-label="Folder" value={activeDraft.folderId ?? ""} onChange={(event) => updateDraft({ folderId: event.target.value ? Number(event.target.value) : null })}><option value="">Unfiled</option>{folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
              <div className="tag-property"><span>Tags</span><div className="tag-list">{tags.map((tag) => <label key={tag.id} className="tag-choice"><input type="checkbox" checked={activeDraft.tagIds.includes(tag.id)} onChange={(event) => updateDraft({ tagIds: event.target.checked ? [...activeDraft.tagIds, tag.id] : activeDraft.tagIds.filter((id) => id !== tag.id) })} />{tag.name}</label>)}
                <form className="tag-create" onSubmit={addTag}><input value={newTag} onChange={(event) => setNewTag(event.target.value)} placeholder="Add a tag" aria-label="New tag name" /><button aria-label="Create tag">＋</button></form>
              </div></div>
            </div>
            <section className="note-ai-tools" aria-label="AI note tools">
              <div className="refine-controls"><label>Refinement level<select value={refinementLevel} onChange={(event) => setRefinementLevel(event.target.value as typeof refinementLevel)}><option value="grammar">Grammar</option><option value="organize">Organize</option><option value="concise">Concise</option><option value="detailed">Detailed</option></select></label><button className="quiet-button" disabled={!activeDraft.noteId || refining || activeDraft.syncState !== "synced"} onClick={() => void requestRefinement(activeDraft)}>{refining ? "Refining…" : "Refine"}</button><span className="ai-status-chip" role="status">{refinementStatus || (refinementOutput !== null ? "suggestion ready" : "ready")}</span></div>
              {aiSettings && <div className="auto-refine-setting"><label><input type="checkbox" checked={aiSettings.auto_refine_after_pause} onChange={(event) => void saveAutoRefine(event.target.checked)} /> Auto-refine after pause</label><label>Delay<select value={aiSettings.pause_seconds} onChange={(event) => void saveAutoRefine(aiSettings.auto_refine_after_pause, Number(event.target.value))}><option value={3}>3 seconds</option><option value={5}>5 seconds</option><option value={10}>10 seconds</option></select></label><small>Raw autosave always stays on.</small></div>}
            </section>
            {refinementOutput !== null && <section className="refinement-review" aria-label="Refinement suggestion"><div><span className="eyebrow">AI SUGGESTION · {refinementStatus.split(" · ")[0]?.toUpperCase() || "DEMO"}</span><span>Raw content remains unchanged until you choose an action.</span></div>{editingCandidate ? <textarea aria-label="Edit refinement suggestion" value={refinementOutput} onChange={(event) => setRefinementOutput(event.target.value)} rows={6} /> : <p>{refinementOutput || "The demo provider returned no changes."}</p>}<div className="refinement-actions"><button className="primary-button" onClick={acceptRefinement}>Accept</button><button className="quiet-button" onClick={() => setEditingCandidate((value) => !value)}>{editingCandidate ? "Finish editing" : "Edit"}</button><button className="quiet-button danger-button" onClick={() => { setRefinementOutput(null); setCandidateVersion(null); setEditingCandidate(false); setRefinementStatus("rejected"); }}>Reject</button></div></section>}
            {activeDraft.noteId && <VoiceCapture noteId={activeDraft.noteId} append={appendTranscript} />}
            <div className="editor-modebar"><div className="mode-tabs" role="tablist" aria-label="Note version"><button role="tab" aria-selected={mode === "raw"} className={mode === "raw" ? "mode-active" : ""} onClick={() => setMode("raw")}>Raw</button><button role="tab" aria-selected={mode === "polished"} className={mode === "polished" ? "mode-active" : ""} onClick={() => setMode("polished")}>Polished</button></div><span>⌥ ⇧ P to switch</span></div>
            <div className="polished-actions"><button className="quiet-button" onClick={() => { setMode("raw"); setShowDiff(false); }}>Restore raw</button><button className="quiet-button" onClick={() => setShowDiff((value) => !value)} disabled={!activeDraft.polishedContent}>{showDiff ? "Hide diff" : "Compare raw and polished"}</button></div>
            {showDiff && activeDraft.polishedContent && <div className="note-diff" aria-label="Raw and polished comparison"><article><h3>Raw</h3><pre>{activeDraft.content}</pre></article><article><h3>Polished</h3><pre>{activeDraft.polishedContent}</pre></article></div>}
            <textarea className="note-content-input" aria-label={mode === "raw" ? "Raw note content" : "Polished note content"} value={mode === "raw" ? activeDraft.content : activeDraft.polishedContent ?? ""} onChange={(event) => mode === "raw" ? updateDraft({ content: event.target.value }) : updateDraft({ polishedContent: event.target.value })} placeholder={mode === "raw" ? "Capture a thought, a question, or a detail worth remembering…" : "Accept or edit a polished version here; raw notes stay preserved."} />
            {activeDraft.noteId && mode === "raw" && activeDraft.content.length > 0 && <NoteDiagramPanel noteId={activeDraft.noteId} content={activeDraft.content} disabled={activeDraft.syncState !== "synced"} />}
            <footer className="editor-footer"><span>Draft stored on this device before sync.</span><span>Ctrl/⌘ S save · Search with Ctrl/⌘ K</span></footer>
          </> : <EmptyState title="A quiet place for your thoughts" description="Create a note to capture what you are learning." />}
          {error && <div className="notes-error"><ErrorState message={error} /><Link href="/login">Sign in to sync your notes</Link></div>}
        </section>
      </div>
    </AppShell>
  );
}
