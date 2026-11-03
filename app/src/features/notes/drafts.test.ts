import { beforeEach, describe, expect, it, vi } from "vitest";

import { LEGACY_DRAFTS_KEY, draftsKey, persistBeforeSync, purgeDrafts, readDrafts, takeLegacyDrafts, writeDraft, type NoteDraft } from "./drafts";

/** In-memory Storage so the tests do not depend on the runtime's localStorage implementation. */
class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  get length() {
    return this.items.size;
  }
  clear() {
    this.items.clear();
  }
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  key(index: number) {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
}

const draft: NoteDraft = {
  localId: "local-note-1",
  noteId: 7,
  version: 3,
  title: "Recovered title",
  content: "Offline changes survive.",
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
  updatedAt: "2026-11-03T10:00:00Z",
  syncState: "pending",
};

describe("local note drafts", () => {
  let storage: MemoryStorage;
  beforeEach(() => {
    storage = new MemoryStorage();
  });

  it("keeps a recoverable draft when server sync fails", async () => {
    const sync = vi.fn(async () => {
      expect(JSON.parse(storage.getItem(draftsKey(1)) ?? "[]")[0].content).toBe(draft.content);
      throw new Error("network unavailable");
    });
    await expect(persistBeforeSync(1, draft, sync, storage)).rejects.toThrow("network unavailable");
    expect(readDrafts(1, storage)[0]).toMatchObject({ content: draft.content, title: draft.title, syncState: "failed" });
  });

  it("isolates drafts per account so another user on the same browser never sees them", () => {
    writeDraft(1, draft, storage);
    expect(readDrafts(2, storage)).toEqual([]);
    purgeDrafts(1, storage);
    expect(readDrafts(1, storage)).toEqual([]);
  });

  it("returns only unsynced legacy drafts for explicit recovery and removes the shared key", () => {
    storage.setItem(LEGACY_DRAFTS_KEY, JSON.stringify([draft, { ...draft, localId: "synced", syncState: "synced" }]));
    expect(takeLegacyDrafts(storage).map((item) => item.localId)).toEqual(["local-note-1"]);
    expect(storage.getItem(LEGACY_DRAFTS_KEY)).toBeNull();
  });
});
