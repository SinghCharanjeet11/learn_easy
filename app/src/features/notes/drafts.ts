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

/** Drafts written before per-account storage. They have no owner, so they are never synced automatically. */
export const LEGACY_DRAFTS_KEY = "learneasy.quick-notes.drafts.v1";

/** Drafts are partitioned per account so a shared browser never shows or syncs another person's notes. */
export function draftsKey(userId: number): string {
  return `learneasy.drafts.v2:${userId}`;
}

function parse(value: string | null): NoteDraft[] {
  try {
    const parsed: unknown = JSON.parse(value ?? "[]");
    return Array.isArray(parsed) ? (parsed as NoteDraft[]) : [];
  } catch {
    return [];
  }
}

export function readDrafts(userId: number, storage: Storage = localStorage): NoteDraft[] {
  return parse(storage.getItem(draftsKey(userId)));
}

export function writeDrafts(userId: number, drafts: NoteDraft[], storage: Storage = localStorage): void {
  storage.setItem(draftsKey(userId), JSON.stringify(drafts));
}

export function writeDraft(userId: number, draft: NoteDraft, storage: Storage = localStorage): void {
  const drafts = readDrafts(userId, storage);
  const index = drafts.findIndex((item) => item.localId === draft.localId);
  if (index === -1) drafts.unshift(draft);
  else drafts[index] = draft;
  writeDrafts(userId, drafts, storage);
}

export function removeDraft(userId: number, localId: string, storage: Storage = localStorage): void {
  writeDrafts(
    userId,
    readDrafts(userId, storage).filter((draft) => draft.localId !== localId),
    storage,
  );
}

export function purgeDrafts(userId: number, storage: Storage = localStorage): void {
  storage.removeItem(draftsKey(userId));
}

export function unsyncedDraftCount(userId: number, storage: Storage = localStorage): number {
  return readDrafts(userId, storage).filter((draft) => draft.syncState !== "synced").length;
}

/**
 * Legacy drafts: synced ones are dropped (the server holds them). Unsynced ones are returned so the
 * person signed in can explicitly keep or discard them; they are never adopted silently.
 */
export function takeLegacyDrafts(storage: Storage = localStorage): NoteDraft[] {
  const legacy = parse(storage.getItem(LEGACY_DRAFTS_KEY)).filter((draft) => draft.syncState !== "synced");
  storage.removeItem(LEGACY_DRAFTS_KEY);
  return legacy;
}

export function hasLegacyDrafts(storage: Storage = localStorage): boolean {
  return parse(storage.getItem(LEGACY_DRAFTS_KEY)).some((draft) => draft.syncState !== "synced");
}

export async function persistBeforeSync<T>(
  userId: number,
  draft: NoteDraft,
  sync: (savedDraft: NoteDraft) => Promise<T>,
  storage: Storage = localStorage,
): Promise<T> {
  writeDraft(userId, draft, storage);
  try {
    return await sync(draft);
  } catch (error) {
    writeDraft(userId, { ...draft, syncState: "failed" }, storage);
    throw error;
  }
}
