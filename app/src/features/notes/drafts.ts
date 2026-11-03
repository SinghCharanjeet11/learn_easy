export type NoteDraft = {
  localId: string;
  noteId: number | null;
  version: number;
  title: string;
  content: string;
  polishedContent: string | null;
  folderId: number | null;
  tagIds: number[];
  isPinned: boolean;
  isFavorite: boolean;
  courseId: string | null;
  lessonId: string | null;
  timestampSeconds: number | null;
  codeLocation: string | null;
  conceptId: string | null;
  updatedAt: string;
  syncState: "pending" | "synced" | "failed";
};

export const DRAFTS_KEY = "learneasy.quick-notes.drafts.v1";

export function readDrafts(storage: Storage = localStorage): NoteDraft[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(DRAFTS_KEY) ?? "[]");
    return Array.isArray(value) ? value as NoteDraft[] : [];
  } catch {
    return [];
  }
}

export function writeDraft(draft: NoteDraft, storage: Storage = localStorage): void {
  const drafts = readDrafts(storage);
  const index = drafts.findIndex((item) => item.localId === draft.localId);
  if (index === -1) drafts.unshift(draft);
  else drafts[index] = draft;
  storage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
}

export function removeDraft(localId: string, storage: Storage = localStorage): void {
  storage.setItem(DRAFTS_KEY, JSON.stringify(readDrafts(storage).filter((draft) => draft.localId !== localId)));
}

export async function persistBeforeSync<T>(
  draft: NoteDraft,
  sync: (savedDraft: NoteDraft) => Promise<T>,
  storage: Storage = localStorage,
): Promise<T> {
  writeDraft(draft, storage);
  try {
    return await sync(draft);
  } catch (error) {
    writeDraft({ ...draft, syncState: "failed" }, storage);
    throw error;
  }
}
