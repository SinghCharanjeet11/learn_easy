"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

import type { NoteDraft } from "./drafts";
import type { Conflict } from "./use-note-sync";

export function Dialog({ open, title, children, labelledBy }: { open: boolean; title: string; children: ReactNode; labelledBy: string }) {
  const reduceMotion = useReducedMotion();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="dialog-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.15 }}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby={labelledBy}
            className="dialog-card"
            initial={reduceMotion ? false : { y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 8, opacity: 0 }}
            transition={{ duration: reduceMotion ? 0 : 0.18, ease: "easeOut" }}
          >
            <h2 id={labelledBy}>{title}</h2>
            {children}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function ConflictDialog({ conflict, onResolve }: { conflict: Conflict | null; onResolve: (choice: "mine" | "server" | "copy") => void }) {
  return (
    <Dialog open={conflict !== null} title="This note changed somewhere else" labelledBy="conflict-title">
      {conflict && (
        <>
          <p>Version {conflict.server.version} on the server is newer than the copy you were editing. Nothing has been lost; choose which version to keep.</p>
          <div className="note-diff" aria-label="Your version and the server version">
            <article>
              <h3>Your version</h3>
              <strong>{conflict.local.title}</strong>
              <pre>{conflict.local.content}</pre>
            </article>
            <article>
              <h3>Server version {conflict.server.version}</h3>
              <strong>{conflict.server.title}</strong>
              <pre>{conflict.server.content}</pre>
            </article>
          </div>
          <div className="dialog-actions">
            <button className="primary-button" onClick={() => onResolve("mine")}>
              Keep mine
            </button>
            <button className="quiet-button" onClick={() => onResolve("server")}>
              Use the server version
            </button>
            <button className="quiet-button" onClick={() => onResolve("copy")}>
              Save mine as a new note
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

export function LegacyDraftsDialog({ drafts, onKeep, onDiscard }: { drafts: NoteDraft[]; onKeep: () => void; onDiscard: () => void }) {
  return (
    <Dialog open={drafts.length > 0} title="Unsynced drafts found on this device" labelledBy="legacy-title">
      <p>
        These drafts were saved on this browser before notes were stored per account, so they may belong to someone else who used this device. Keep them only if
        they are yours.
      </p>
      <ul className="legacy-drafts">
        {drafts.map((draft) => (
          <li key={draft.localId}>
            <strong>{draft.title || "Untitled note"}</strong>
            <span>{draft.content.slice(0, 120) || "No content"}</span>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        <button className="primary-button" onClick={onKeep}>
          They are mine, add them to my notes
        </button>
        <button className="quiet-button danger-button" onClick={onDiscard}>
          Discard them
        </button>
      </div>
    </Dialog>
  );
}
