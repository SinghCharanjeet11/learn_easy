"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError, errorMessage } from "@/lib/http";
import { notesApi, type NoteRecord } from "./api";
import { persistBeforeSync, readDrafts, removeDraft, writeDraft, writeDrafts, type NoteDraft } from "./drafts";

export function draftFromNote(note: NoteRecord): NoteDraft {
  return {
    localId: `note-${note.id}`,
    noteId: note.id,
    version: note.version,
    title: note.title,
    content: note.content,
    polishedContent: note.polished_content ?? null,
    folderId: note.folder_id ?? null,
    tagIds: note.tags.map((tag) => tag.id),
    isPinned: note.is_pinned,
    isFavorite: note.is_favorite,
    courseId: note.course_id ?? null,
    lessonId: note.lesson_id ?? null,
    timestampSeconds: note.timestamp_seconds ?? null,
    codeLocation: note.code_location ?? null,
    conceptId: note.concept_id ?? null,
    updatedAt: note.updated_at,
    syncState: "synced",
  };
}

/** Raw fields only: the polished version changes through its own endpoints (accept or explicit edit). */
export function draftPayload(draft: NoteDraft) {
  return {
    title: draft.title,
    content: draft.content,
    folder_id: draft.folderId,
    tag_ids: draft.tagIds,
    is_pinned: draft.isPinned,
    is_favorite: draft.isFavorite,
    course_id: draft.courseId,
    lesson_id: draft.lessonId,
    timestamp_seconds: draft.timestampSeconds,
    code_location: draft.codeLocation,
    concept_id: draft.conceptId,
  };
}

export function createDraft(): NoteDraft {
  return {
    localId: `local-${crypto.randomUUID()}`,
    noteId: null,
    version: 0,
    title: "Untitled note",
    content: "",
    polishedContent: null,
    folderId: null,
    tagIds: [],
    isPinned: false,
    isFavorite: false,
    courseId: null,
    lessonId: null,
    timestampSeconds: null,
    codeLocation: null,
    conceptId: null,
    updatedAt: new Date().toISOString(),
    syncState: "pending",
  };
}

export type Conflict = { local: NoteDraft; server: NoteRecord };

const sortDrafts = (drafts: NoteDraft[]) =>
  [...drafts].sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || Date.parse(b.updatedAt) - Date.parse(a.updatedAt));

export function useNoteSync(userId: number) {
  const [drafts, setDrafts] = useState<NoteDraft[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const currentDraftRef = useRef<NoteDraft | null>(null);
  const inFlight = useRef(new Set<string>());
  const activeDraft = drafts.find((draft) => draft.localId === activeId) ?? null;
  useEffect(() => {
    currentDraftRef.current = activeDraft;
  }, [activeDraft]);

  const replaceDraft = useCallback(
    (updated: NoteDraft, previousLocalId = updated.localId) => {
      writeDraft(userId, updated);
      if (previousLocalId === currentDraftRef.current?.localId) currentDraftRef.current = updated;
      setDrafts((existing) => sortDrafts(existing.map((draft) => (draft.localId === previousLocalId ? updated : draft))));
    },
    [userId],
  );

  const mergeServerNotes = useCallback(
    (records: NoteRecord[]) => {
      const local = readDrafts(userId).map((draft) => (draft.syncState === "synced" ? draft : { ...draft, syncState: "pending" as const }));
      const next = [...local];
      for (const record of records) {
        const index = next.findIndex((draft) => draft.noteId === record.id);
        if (index < 0) next.push(draftFromNote(record));
        else if (next[index].syncState === "synced" && next[index].version < record.version) next[index] = draftFromNote(record);
      }
      writeDrafts(userId, next);
      setDrafts(sortDrafts(next));
      setActiveId((previous) => previous ?? sortDrafts(next)[0]?.localId ?? null);
    },
    [userId],
  );

  const refresh = useCallback(
    async (search = "") => {
      try {
        mergeServerNotes(await notesApi.list(search));
        setError(null);
      } catch (reason) {
        const local = readDrafts(userId);
        setDrafts(sortDrafts(local));
        setActiveId((previous) => previous ?? local[0]?.localId ?? null);
        setError(errorMessage(reason, "Notes are currently unavailable"));
      } finally {
        setLoading(false);
      }
    },
    [mergeServerNotes, userId],
  );

  const updateDraft = useCallback(
    (changes: Partial<NoteDraft>) => {
      const current = currentDraftRef.current;
      if (!current) return;
      replaceDraft({ ...current, ...changes, updatedAt: new Date().toISOString(), syncState: changes.syncState ?? "pending" });
    },
    [replaceDraft],
  );

  const applyServerNote = useCallback(
    (note: NoteRecord, localId?: string) => {
      replaceDraft(draftFromNote(note), localId ?? `note-${note.id}`);
      setActiveId(`note-${note.id}`);
    },
    [replaceDraft],
  );

  const syncDraft = useCallback(
    async (draft: NoteDraft) => {
      if (inFlight.current.has(draft.localId)) return;
      inFlight.current.add(draft.localId);
      setSyncing(true);
      const payload = draftPayload(draft);
      try {
        const saved = await persistBeforeSync(userId, draft, (pending) =>
          pending.noteId === null ? notesApi.create(payload) : notesApi.save(pending.noteId, pending.version, { ...payload, base_version: pending.version }),
        );
        const latest = currentDraftRef.current;
        const unchanged = latest?.localId === draft.localId && JSON.stringify(draftPayload(latest)) === JSON.stringify(payload);
        const base = latest?.localId === draft.localId ? latest : draft;
        const updated: NoteDraft = {
          ...base,
          noteId: saved.id,
          version: saved.version,
          polishedContent: saved.polished_content ?? null,
          updatedAt: saved.updated_at,
          syncState: unchanged || latest?.localId !== draft.localId ? "synced" : "pending",
        };
        if (draft.noteId === null) {
          // A new note keeps a stable id from now on so later edits update it instead of creating another note.
          removeDraft(userId, draft.localId);
          replaceDraft({ ...updated, localId: `note-${saved.id}` }, draft.localId);
          setActiveId((previous) => (previous === draft.localId ? `note-${saved.id}` : previous));
        } else replaceDraft(updated);
        setError(null);
      } catch (reason) {
        const latest = currentDraftRef.current?.localId === draft.localId ? currentDraftRef.current : draft;
        replaceDraft({ ...latest, syncState: "failed" });
        if (reason instanceof ApiError && reason.code === "version_conflict" && draft.noteId !== null) {
          try {
            setConflict({ local: latest, server: await notesApi.get(draft.noteId) });
          } catch (fetchError) {
            setError(errorMessage(fetchError, "Could not load the latest version"));
          }
        } else setError(errorMessage(reason, "Draft saved on this device; server sync failed"));
      } finally {
        inFlight.current.delete(draft.localId);
        setSyncing(inFlight.current.size > 0);
      }
    },
    [replaceDraft, userId],
  );

  useEffect(() => {
    if (!activeDraft || activeDraft.syncState !== "pending" || conflict) return;
    const timer = window.setTimeout(() => void syncDraft(activeDraft), 650);
    return () => window.clearTimeout(timer);
  }, [activeDraft, conflict, syncDraft]);

  useEffect(() => {
    function onOnline() {
      if (currentDraftRef.current?.syncState === "failed") updateDraft({ syncState: "pending" });
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [updateDraft]);

  const resolveConflict = useCallback(
    async (choice: "mine" | "server" | "copy") => {
      if (!conflict) return;
      const { local, server } = conflict;
      setConflict(null);
      try {
        if (choice === "server") applyServerNote(server, local.localId);
        else if (choice === "mine")
          applyServerNote(await notesApi.save(server.id, server.version, { ...draftPayload(local), base_version: server.version }), local.localId);
        else {
          const copy = await notesApi.create({ ...draftPayload(local), title: `${local.title} (my copy)` });
          applyServerNote(server, local.localId);
          mergeServerNotes([copy]);
          setActiveId(`note-${copy.id}`);
        }
      } catch (reason) {
        setError(errorMessage(reason, "Could not resolve the conflict"));
      }
    },
    [applyServerNote, conflict, mergeServerNotes],
  );

  const createNewNote = useCallback(() => {
    const draft = createDraft();
    writeDraft(userId, draft);
    currentDraftRef.current = draft;
    setDrafts((existing) => [draft, ...existing]);
    setActiveId(draft.localId);
  }, [userId]);

  const removeActiveNote = useCallback(async () => {
    const draft = currentDraftRef.current;
    if (!draft) return;
    try {
      if (draft.noteId !== null) await notesApi.remove(draft.noteId, draft.version);
      removeDraft(userId, draft.localId);
      const remaining = drafts.filter((item) => item.localId !== draft.localId);
      setDrafts(remaining);
      setActiveId(remaining[0]?.localId ?? null);
      currentDraftRef.current = remaining[0] ?? null;
    } catch (reason) {
      setError(errorMessage(reason, "Could not delete note"));
    }
  }, [drafts, userId]);

  const selectNote = useCallback((draft: NoteDraft) => {
    currentDraftRef.current = draft;
    setActiveId(draft.localId);
  }, []);

  return {
    drafts,
    activeDraft,
    activeId,
    loading,
    syncing,
    error,
    setError,
    conflict,
    refresh,
    mergeServerNotes,
    updateDraft,
    applyServerNote,
    resolveConflict,
    createNewNote,
    removeActiveNote,
    selectNote,
  };
}
