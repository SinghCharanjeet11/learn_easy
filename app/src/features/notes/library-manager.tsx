"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

import { errorMessage } from "@/lib/http";
import { notesApi, type FolderRecord, type TagRecord } from "./api";

type Item = { id: number; name: string };

function ItemRow({ item, onRename, onDelete }: { item: Item; onRename: (name: string) => Promise<void>; onDelete: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  return (
    <li className="library-item">
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) void onRename(name.trim()).then(() => setEditing(false));
          }}
        >
          <input aria-label={`Rename ${item.name}`} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoFocus />
          <button className="quiet-button">Save</button>
          <button
            type="button"
            className="quiet-button"
            onClick={() => {
              setEditing(false);
              setName(item.name);
            }}
          >
            Cancel
          </button>
        </form>
      ) : (
        <>
          <span>{item.name}</span>
          <button className="icon-button" aria-label={`Rename ${item.name}`} onClick={() => setEditing(true)}>
            <Pencil size={13} aria-hidden="true" />
          </button>
          <button className="icon-button" aria-label={`Delete ${item.name}`} onClick={() => void onDelete()}>
            <Trash2 size={13} aria-hidden="true" />
          </button>
        </>
      )}
    </li>
  );
}

export function LibraryManager({
  folders,
  tags,
  onFolders,
  onTags,
}: {
  folders: FolderRecord[];
  tags: TagRecord[];
  onFolders: (folders: FolderRecord[]) => void;
  onTags: (tags: TagRecord[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const sorted = <T extends Item>(items: T[]) => [...items].sort((a, b) => a.name.localeCompare(b.name));

  async function attempt(action: () => Promise<void>) {
    setError("");
    try {
      await action();
    } catch (reason) {
      setError(errorMessage(reason, "That change could not be saved"));
    }
  }

  return (
    <section className="library-manager">
      <button className="folder-item" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {open ? "Done managing" : "Manage folders and tags"}
      </button>
      {open && (
        <div className="library-panel">
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <h3>Folders</h3>
          <ul>
            {folders.map((folder) => (
              <ItemRow
                key={folder.id}
                item={folder}
                onRename={(name) =>
                  attempt(async () => {
                    const updated = await notesApi.renameFolder(folder.id, name);
                    onFolders(sorted(folders.map((item) => (item.id === folder.id ? updated : item))));
                  })
                }
                onDelete={() =>
                  attempt(async () => {
                    await notesApi.deleteFolder(folder.id);
                    onFolders(folders.filter((item) => item.id !== folder.id));
                  })
                }
              />
            ))}
          </ul>
          <h3>Tags</h3>
          <ul>
            {tags.map((tag) => (
              <ItemRow
                key={tag.id}
                item={tag}
                onRename={(name) =>
                  attempt(async () => {
                    const updated = await notesApi.renameTag(tag.id, name);
                    onTags(sorted(tags.map((item) => (item.id === tag.id ? updated : item))));
                  })
                }
                onDelete={() =>
                  attempt(async () => {
                    await notesApi.deleteTag(tag.id);
                    onTags(tags.filter((item) => item.id !== tag.id));
                  })
                }
              />
            ))}
          </ul>
          <small>A folder or tag that is still in use cannot be deleted; move or untag those notes first.</small>
        </div>
      )}
    </section>
  );
}
