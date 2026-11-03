import { beforeEach, describe, expect, it, vi } from "vitest";

import { DRAFTS_KEY, persistBeforeSync, readDrafts, type NoteDraft } from "./drafts";

const draft: NoteDraft = {
  localId: "local-note-1", noteId: 7, version: 3, title: "Recovered title", content: "Offline changes survive.",
  polishedContent: null, folderId: null, tagIds: [], isPinned: false, isFavorite: false, courseId: null,
  lessonId: null, timestampSeconds: null, codeLocation: null, conceptId: null,
  updatedAt: "2026-11-03T10:00:00Z", syncState: "pending",
};

describe("local note drafts", () => {
  beforeEach(() => localStorage.clear());

  it("keeps a recoverable draft when server sync fails", async () => {
    const sync = vi.fn(async () => {
      expect(JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? "[]")[0].content).toBe(draft.content);
      throw new Error("network unavailable");
    });

    await expect(persistBeforeSync(draft, sync)).rejects.toThrow("network unavailable");

    expect(readDrafts()[0]).toMatchObject({ content: draft.content, title: draft.title, syncState: "failed" });
  });
});
