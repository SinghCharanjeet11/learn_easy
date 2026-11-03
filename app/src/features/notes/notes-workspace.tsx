"use client";

import { Plus, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { errorMessage } from "@/lib/http";
import { useSessionStore } from "@/stores/session";
import { notesApi, type FolderRecord, type NoteAISettings, type TagRecord } from "./api";
import { takeLegacyDrafts, writeDraft, type NoteDraft } from "./drafts";
import { LibraryManager } from "./library-manager";
import { ConflictDialog, LegacyDraftsDialog } from "./note-dialogs";
import { NoteDiagramPanel } from "./note-diagram-panel";
import { RefinementPanel } from "./refinement-panel";
import { RevisionHistory } from "./revision-history";
import { useNoteSync } from "./use-note-sync";
import { VoiceCapture } from "./voice-capture";

function syncLabel(draft: NoteDraft, syncing: boolean): string {
  if (syncing) return "Saving…";
  if (draft.syncState === "synced") return "All changes saved";
  if (draft.syncState === "failed") return "Saved on this device · sync paused";
  return draft.noteId ? "Changes waiting to sync" : "Local draft · creating note";
}

function NotesEditor({ userId }: { userId: number }) {
  const sync = useNoteSync(userId);
  const { activeDraft, updateDraft } = sync;
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [tags, setTags] = useState<TagRecord[]>([]);
  const [aiSettings, setAISettings] = useState<NoteAISettings | null>(null);
  const [folderFilter, setFolderFilter] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"raw" | "polished">("raw");
  const [polishedDraft, setPolishedDraft] = useState<string | null>(null);
  const [newTag, setNewTag] = useState("");
  const [newFolder, setNewFolder] = useState("");
  const [legacy, setLegacy] = useState<NoteDraft[]>([]);
  const [showDiff, setShowDiff] = useState(false);
  const [contentEditedAt, setContentEditedAt] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const { refresh, setError, createNewNote } = sync;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        setLegacy(takeLegacyDrafts());
      } catch {
        setLegacy([]);
      }
      void refresh();
      void Promise.all([notesApi.folders(), notesApi.tags(), notesApi.aiSettings()])
        .then(([folderRecords, tagRecords, preferences]) => {
          setFolders(folderRecords);
          setTags(tagRecords);
          setAISettings(preferences);
        })
        .catch((reason: unknown) => setError(errorMessage(reason, "Notes settings are unavailable")));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh, setError]);

  useEffect(() => {
    function onShortcut(event: globalThis.KeyboardEvent) {
      if (event.altKey && event.shiftKey && event.key.toLowerCase() === "p") {
        event.preventDefault();
        setMode((value) => (value === "raw" ? "polished" : "raw"));
        return;
      }
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key.toLowerCase() === "n") {
        event.preventDefault();
        createNewNote();
        setMode("raw");
      }
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        updateDraft({ syncState: "pending" });
      }
    }
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [createNewNote, updateDraft]);

  const visible = useMemo(
    () =>
      sync.drafts.filter((draft) => {
        const needle = query.toLowerCase();
        const text = `${draft.title} ${draft.content} ${draft.polishedContent ?? ""}`.toLowerCase();
        const tagMatch = draft.tagIds.some((id) =>
          tags
            .find((tag) => tag.id === id)
            ?.name.toLowerCase()
            .includes(needle),
        );
        return (!query || text.includes(needle) || tagMatch) && (folderFilter === null || draft.folderId === folderFilter);
      }),
    [folderFilter, query, sync.drafts, tags],
  );

  async function searchNotes(value: string) {
    setQuery(value);
    try {
      sync.mergeServerNotes(await notesApi.list(value.trim()));
    } catch (reason) {
      setError(errorMessage(reason, "Search is unavailable"));
    }
  }

  async function addFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newFolder.trim()) return;
    try {
      const folder = await notesApi.createFolder(newFolder.trim());
      setFolders((existing) => [...existing, folder].sort((a, b) => a.name.localeCompare(b.name)));
      setNewFolder("");
    } catch (reason) {
      setError(errorMessage(reason, "Could not create folder"));
    }
  }

  async function addTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newTag.trim()) return;
    try {
      const tag = await notesApi.createTag(newTag.trim());
      setTags((existing) => [...existing, tag].sort((a, b) => a.name.localeCompare(b.name)));
      updateDraft({ tagIds: [...(activeDraft?.tagIds ?? []), tag.id] });
      setNewTag("");
    } catch (reason) {
      setError(errorMessage(reason, "Could not create tag"));
    }
  }

  async function savePolished() {
    if (!activeDraft?.noteId || polishedDraft === null) return;
    try {
      sync.applyServerNote(await notesApi.savePolished(activeDraft.noteId, activeDraft.version, polishedDraft), activeDraft.localId);
      setPolishedDraft(null);
    } catch (reason) {
      setError(errorMessage(reason, "Could not save the polished version"));
    }
  }

  function keepLegacy() {
    for (const draft of legacy) writeDraft(userId, { ...draft, noteId: null, version: 0, localId: `local-${crypto.randomUUID()}`, syncState: "pending" });
    setLegacy([]);
    void refresh();
  }

  function searchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      void searchNotes("");
      searchRef.current?.blur();
    }
  }

  const polishedValue = polishedDraft ?? activeDraft?.polishedContent ?? "";
  return (
    <div className="notes-workspace">
      <aside className="notes-rail" aria-label="Notes library">
        <div className="notes-rail-heading">
          <div>
            <span className="eyebrow">QUICK NOTES</span>
            <h1>Your notebook</h1>
          </div>
          <button
            className="icon-button"
            aria-label="Create a new note"
            onClick={() => {
              createNewNote();
              setMode("raw");
            }}
          >
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        <label className="notes-search">
          <Search size={14} aria-hidden="true" />
          <input
            ref={searchRef}
            value={query}
            onChange={(event) => void searchNotes(event.target.value)}
            onKeyDown={searchKeyDown}
            placeholder="Search notes…"
            aria-label="Search notes"
          />
          <kbd>Ctrl K</kbd>
        </label>
        <div className="notes-section-label">
          {folderFilter === null ? "RECENT NOTES" : folders.find((folder) => folder.id === folderFilter)?.name.toUpperCase()}
        </div>
        {folderFilter !== null && (
          <button className="folder-item" onClick={() => setFolderFilter(null)}>
            ← All notes
          </button>
        )}
        <div className="recent-notes">
          {visible.map((draft) => (
            <button
              key={draft.localId}
              onClick={() => {
                sync.selectNote(draft);
                setMode("raw");
                setPolishedDraft(null);
              }}
              className={`recent-note ${sync.activeId === draft.localId ? "recent-note-active" : ""}`}
            >
              <span className="recent-note-title">
                {draft.isPinned && <span aria-label="Pinned">◆ </span>}
                {draft.title || "Untitled note"}
              </span>
              <span className="recent-note-preview">{draft.content.slice(0, 72) || "No content yet"}</span>
              <span className="recent-note-date">
                {new Date(draft.updatedAt).toLocaleDateString()}
                {draft.syncState !== "synced" ? " · unsynced" : ""}
              </span>
            </button>
          ))}
          {!visible.length && <p className="notes-hint">{query ? "No matching notes." : "Your recent notes will appear here."}</p>}
        </div>
        <div className="notes-section-label">FOLDERS</div>
        <div className="folder-list">
          {folders.map((folder) => (
            <button key={folder.id} className="folder-item" aria-pressed={folderFilter === folder.id} onClick={() => setFolderFilter(folder.id)}>
              <span>▱</span>
              {folder.name}
            </button>
          ))}
        </div>
        <form className="inline-create" onSubmit={addFolder}>
          <input
            value={newFolder}
            onChange={(event) => setNewFolder(event.target.value)}
            placeholder="New folder"
            aria-label="New folder name"
            maxLength={120}
          />
          <button aria-label="Add folder">＋</button>
        </form>
        <LibraryManager folders={folders} tags={tags} onFolders={setFolders} onTags={setTags} />
        <div className="notes-rail-bottom">
          <span className="demo-badge">RAW AUTOSAVE ON</span>
          <span>Ctrl/⌘ N new · Ctrl/⌘ S save</span>
        </div>
      </aside>

      <section className="note-editor" aria-label="Note editor">
        {sync.loading && !activeDraft ? (
          <LoadingState label="Loading your notes" />
        ) : activeDraft ? (
          <>
            <header className="editor-toolbar">
              <div className="sync-status" role="status">
                <span className={`sync-dot sync-${sync.syncing ? "saving" : activeDraft.syncState}`} />
                {syncLabel(activeDraft, sync.syncing)}
              </div>
              <div className="editor-actions">
                {activeDraft.syncState === "failed" && !sync.conflict && (
                  <button className="quiet-button" onClick={() => updateDraft({ syncState: "pending" })}>
                    Retry sync
                  </button>
                )}
                <button
                  className={`quiet-button ${activeDraft.isPinned ? "quiet-selected" : ""}`}
                  aria-pressed={activeDraft.isPinned}
                  onClick={() => updateDraft({ isPinned: !activeDraft.isPinned })}
                >
                  Pin
                </button>
                <button
                  className={`quiet-button ${activeDraft.isFavorite ? "quiet-selected" : ""}`}
                  aria-pressed={activeDraft.isFavorite}
                  onClick={() => updateDraft({ isFavorite: !activeDraft.isFavorite })}
                >
                  Favorite
                </button>
                {activeDraft.noteId && (
                  <RevisionHistory
                    noteId={activeDraft.noteId}
                    version={activeDraft.version}
                    onRestored={(note) => sync.applyServerNote(note, activeDraft.localId)}
                  />
                )}
                <button
                  className="quiet-button danger-button"
                  onClick={() => {
                    if (window.confirm("Delete this note and its history?")) void sync.removeActiveNote();
                  }}
                >
                  Delete
                </button>
              </div>
            </header>
            <div className="editor-meta">
              <span>RAW NOTES ARE PRESERVED AS REVISION HISTORY</span>
              <span>{activeDraft.version ? `VERSION ${activeDraft.version}` : "NOT SYNCED"}</span>
            </div>
            <input
              className="note-title-input"
              aria-label="Note title"
              value={activeDraft.title}
              maxLength={240}
              onChange={(event) => updateDraft({ title: event.target.value })}
              placeholder="Untitled note"
            />
            <div className="note-properties">
              <label>
                Folder
                <select
                  aria-label="Folder"
                  value={activeDraft.folderId ?? ""}
                  onChange={(event) => updateDraft({ folderId: event.target.value ? Number(event.target.value) : null })}
                >
                  <option value="">Unfiled</option>
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="tag-property">
                <span>Tags</span>
                <div className="tag-list">
                  {tags.map((tag) => (
                    <label key={tag.id} className="tag-choice">
                      <input
                        type="checkbox"
                        checked={activeDraft.tagIds.includes(tag.id)}
                        onChange={(event) =>
                          updateDraft({ tagIds: event.target.checked ? [...activeDraft.tagIds, tag.id] : activeDraft.tagIds.filter((id) => id !== tag.id) })
                        }
                      />
                      {tag.name}
                    </label>
                  ))}
                  <form className="tag-create" onSubmit={addTag}>
                    <input
                      value={newTag}
                      onChange={(event) => setNewTag(event.target.value)}
                      placeholder="Add a tag"
                      aria-label="New tag name"
                      maxLength={64}
                    />
                    <button aria-label="Create tag">＋</button>
                  </form>
                </div>
              </div>
            </div>
            <RefinementPanel
              draft={activeDraft}
              settings={aiSettings}
              contentEditedAt={contentEditedAt}
              onSettings={setAISettings}
              onAccepted={(note) => {
                sync.applyServerNote(note, activeDraft.localId);
                setMode("polished");
              }}
            />
            {activeDraft.noteId && (
              <VoiceCapture
                noteId={activeDraft.noteId}
                append={(transcript) => {
                  updateDraft({ content: `${activeDraft.content}${activeDraft.content.endsWith("\n") || !activeDraft.content ? "" : "\n\n"}${transcript}` });
                  setMode("raw");
                }}
              />
            )}
            <div className="editor-modebar">
              <div className="mode-tabs" role="tablist" aria-label="Note version">
                <button role="tab" aria-selected={mode === "raw"} className={mode === "raw" ? "mode-active" : ""} onClick={() => setMode("raw")}>
                  Raw
                </button>
                <button role="tab" aria-selected={mode === "polished"} className={mode === "polished" ? "mode-active" : ""} onClick={() => setMode("polished")}>
                  Polished
                </button>
              </div>
              <span>⌥ ⇧ P to switch</span>
            </div>
            <div className="polished-actions">
              <button className="quiet-button" onClick={() => setShowDiff((value) => !value)} disabled={!activeDraft.polishedContent}>
                {showDiff ? "Hide comparison" : "Compare raw and polished"}
              </button>
              {mode === "polished" && polishedDraft !== null && (
                <>
                  <button className="primary-button" onClick={() => void savePolished()} disabled={activeDraft.syncState !== "synced"}>
                    Save polished version
                  </button>
                  <button className="quiet-button" onClick={() => setPolishedDraft(null)}>
                    Discard polished edits
                  </button>
                </>
              )}
            </div>
            {showDiff && activeDraft.polishedContent && (
              <div className="note-diff" aria-label="Raw and polished comparison">
                <article>
                  <h3>Raw</h3>
                  <pre>{activeDraft.content}</pre>
                </article>
                <article>
                  <h3>Polished</h3>
                  <pre>{activeDraft.polishedContent}</pre>
                </article>
              </div>
            )}
            {mode === "raw" ? (
              <textarea
                className="note-content-input"
                aria-label="Raw note content"
                value={activeDraft.content}
                onChange={(event) => {
                  updateDraft({ content: event.target.value });
                  setContentEditedAt(Date.now());
                }}
                placeholder="Capture a thought, a question, or a detail worth remembering…"
              />
            ) : (
              <textarea
                className="note-content-input"
                aria-label="Polished note content"
                value={polishedValue}
                disabled={!activeDraft.noteId}
                onChange={(event) => setPolishedDraft(event.target.value)}
                placeholder="Accept a refinement or write a polished version here; raw notes stay preserved."
              />
            )}
            {activeDraft.noteId && mode === "raw" && activeDraft.content.length > 0 && (
              <NoteDiagramPanel noteId={activeDraft.noteId} content={activeDraft.content} disabled={activeDraft.syncState !== "synced"} />
            )}
            <footer className="editor-footer">
              <span>Drafts are stored on this device for your account only, before sync.</span>
              <span>Ctrl/⌘ S save · Search with Ctrl/⌘ K</span>
            </footer>
          </>
        ) : (
          <div className="note-editor-empty">
            <EmptyState title="A quiet place for your thoughts" description="Create a note to capture what you are learning." />
          </div>
        )}
        {sync.error && (
          <div className="notes-error">
            <ErrorState message={sync.error} />
          </div>
        )}
      </section>
      <ConflictDialog conflict={sync.conflict} onResolve={(choice) => void sync.resolveConflict(choice)} />
      <LegacyDraftsDialog drafts={legacy} onKeep={keepLegacy} onDiscard={() => setLegacy([])} />
    </div>
  );
}

export function NotesWorkspace() {
  const user = useSessionStore((state) => state.user);
  return <AppShell>{user && <NotesEditor key={user.id} userId={user.id} />}</AppShell>;
}
