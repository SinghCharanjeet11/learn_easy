"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { ragApi, type LearningResource, type ResourceChunk, type ResourceSource, type TextResourceSource } from "@/features/rag/api";
import { errorMessage } from "@/lib/http";

const sourceTypes: { value: ResourceSource; label: string; accept: string }[] = [
  { value: "note", label: "Text notes", accept: ".txt,.md,text/plain,text/markdown" },
  { value: "transcript", label: "Timestamped transcript", accept: ".vtt,.srt,.json,.txt" },
  { value: "pdf", label: "PDF document", accept: ".pdf,application/pdf" },
  { value: "slides", label: "Slide text", accept: ".txt,.md,.json" },
  { value: "code", label: "Code file", accept: ".py,.js,.jsx,.ts,.tsx,.java,.go,.rs,.c,.h,.cpp,.hpp,.cs,.rb,.php,.sql,.sh,.html,.css" },
];

/** The server picks a parser from the extension, so pasted text gets one matching its type and shape. */
function pastedFilename(type: TextResourceSource, text: string): string {
  const json = /^[[{]/.test(text.trim());
  if (type === "transcript") return json ? "pasted.json" : "pasted.vtt";
  if (type === "slides") return json ? "pasted.json" : "pasted.md";
  return type === "code" ? "pasted.py" : "pasted.md";
}

function chunkLocation(chunk: ResourceChunk): string {
  if (chunk.start_ts !== null && chunk.start_ts !== undefined) return `${Math.floor(chunk.start_ts)}s – ${Math.floor(chunk.end_ts ?? chunk.start_ts)}s`;
  if (chunk.page) return `Page ${chunk.page}`;
  if (chunk.slide) return `Slide ${chunk.slide}`;
  if (chunk.code_path) return `${chunk.code_path}:${chunk.line_start}–${chunk.line_end}`;
  return `Section ${chunk.ordinal + 1}`;
}

function ResourceDetail({
  resource,
  focusChunk,
  bound,
  onClose,
}: {
  resource: LearningResource;
  focusChunk: number | null;
  bound: number | null;
  onClose: () => void;
}) {
  const [chunks, setChunks] = useState<ResourceChunk[] | null>(null);
  const [error, setError] = useState("");
  const focusRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    let active = true;
    ragApi
      .chunks(resource.id, bound)
      .then((items) => {
        if (active) setChunks(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, "Could not load chunks"));
      });
    return () => {
      active = false;
    };
  }, [bound, resource.id]);
  useEffect(() => {
    focusRef.current?.scrollIntoView({ block: "center" });
    focusRef.current?.focus();
  }, [chunks]);
  return (
    <section className="rag-panel resource-detail" aria-label={`${resource.title} source text`}>
      <div className="rag-panel-heading">
        <span className="eyebrow">SOURCE VIEW{bound !== null ? ` · UP TO ${bound}s` : ""}</span>
        <h2>{resource.title}</h2>
        <button className="quiet-button" onClick={onClose}>
          Close
        </button>
      </div>
      {error && <ErrorState message={error} />}
      {!chunks ? (
        <LoadingState label="Loading source text" />
      ) : (
        <ol className="chunk-list">
          {chunks.map((chunk) => (
            <li
              key={chunk.id}
              ref={chunk.id === focusChunk ? focusRef : undefined}
              tabIndex={chunk.id === focusChunk ? -1 : undefined}
              className={chunk.id === focusChunk ? "chunk-focus" : ""}
            >
              <span className="eyebrow">
                {chunkLocation(chunk)}
                {chunk.id === focusChunk ? " · CITED" : ""}
              </span>
              <p>{chunk.content}</p>
            </li>
          ))}
        </ol>
      )}
      {chunks && focusChunk !== null && !chunks.some((chunk) => chunk.id === focusChunk) && (
        <p className="notes-hint">The cited passage is outside the current time limit.</p>
      )}
    </section>
  );
}

export function ResourcesWorkspace() {
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [sourceType, setSourceType] = useState<ResourceSource>("note");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteType, setPasteType] = useState<TextResourceSource>("note");
  const [pasteText, setPasteText] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [detail, setDetail] = useState<{ id: number; chunk: number | null; bound: number | null } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setResources(await ragApi.list());
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason, "Resources are unavailable"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh();
      const params = new URLSearchParams(window.location.search);
      const id = Number(params.get("resource"));
      if (id) setDetail({ id, chunk: Number(params.get("chunk")) || null, bound: params.get("t") === null ? null : Number(params.get("t")) });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!resources.some((resource) => resource.status === "indexing")) return;
    const timer = window.setTimeout(() => void refresh(), 3000);
    return () => window.clearTimeout(timer);
  }, [refresh, resources]);

  function changeSource(event: ChangeEvent<HTMLSelectElement>) {
    setSourceType(event.target.value as ResourceSource);
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const resource = await ragApi.upload(file, sourceType, title);
      setResources((existing) => [resource, ...existing]);
      setTitle("");
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    } catch (reason) {
      setError(errorMessage(reason, "Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  async function paste(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pasteTitle.trim() || !pasteText.trim()) return;
    setUploading(true);
    setError(null);
    try {
      const resource = await ragApi.createText({
        title: pasteTitle.trim(),
        source_type: pasteType,
        text: pasteText,
        filename: pastedFilename(pasteType, pasteText),
      });
      setResources((existing) => [resource, ...existing]);
      setPasteTitle("");
      setPasteText("");
    } catch (reason) {
      setError(errorMessage(reason, "Could not add the pasted text"));
    } finally {
      setUploading(false);
    }
  }

  async function remove(resource: LearningResource) {
    if (!window.confirm(`Delete “${resource.title}” and its indexed text?`)) return;
    try {
      await ragApi.remove(resource.id);
      setResources((existing) => existing.filter((item) => item.id !== resource.id));
      if (detail?.id === resource.id) setDetail(null);
    } catch (reason) {
      setError(errorMessage(reason, "Could not delete resource"));
    }
  }

  async function reindex() {
    try {
      const result = await ragApi.reindex();
      setNotice(
        result.queued ? `Re-indexing ${result.queued} resource(s) with the current embedding model.` : "All resources already use the current embedding model.",
      );
      void refresh();
    } catch (reason) {
      setError(errorMessage(reason, "Could not start re-indexing"));
    }
  }

  const selected = sourceTypes.find((source) => source.value === sourceType) ?? sourceTypes[0];
  const detailResource = detail ? resources.find((resource) => resource.id === detail.id) : undefined;
  return (
    <AppShell>
      <header className="page-header rag-page-header">
        <div className="welcome-row">
          <span className="eyebrow">LEARNING LIBRARY</span>
        </div>
        <h1>Your learning resources</h1>
        <p>Upload course material to ground tutor answers. Files are private to your account and the original file is not stored.</p>
      </header>
      <div className="resource-layout">
        <section className="rag-panel">
          <div className="rag-panel-heading">
            <span className="eyebrow">ADD SOURCE</span>
            <h2>Bring in material to study</h2>
          </div>
          <form className="resource-upload-form" onSubmit={upload}>
            <label>
              Resource type
              <select value={sourceType} onChange={changeSource}>
                {sourceTypes.map((source) => (
                  <option key={source.value} value={source.value}>
                    {source.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Display title <span className="optional-label">OPTIONAL</span>
              <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Use the filename if blank" maxLength={240} />
            </label>
            <label className="upload-dropzone">
              <span className="upload-icon">↑</span>
              <strong>{file?.name ?? "Choose a file to upload"}</strong>
              <span>Up to 10 MB</span>
              <input ref={fileInputRef} type="file" accept={selected.accept} required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
            </label>
            <button className="primary-button" disabled={!file || uploading}>
              {uploading ? "Extracting and indexing…" : "Upload resource"}
            </button>
          </form>
          <form className="resource-upload-form paste-form" onSubmit={paste}>
            <div className="rag-panel-heading">
              <span className="eyebrow">OR PASTE TEXT</span>
            </div>
            <label>
              Title
              <input value={pasteTitle} onChange={(event) => setPasteTitle(event.target.value)} maxLength={240} required />
            </label>
            <label>
              Type
              <select value={pasteType} onChange={(event) => setPasteType(event.target.value as TextResourceSource)}>
                <option value="note">Notes</option>
                <option value="transcript">Transcript (VTT or JSON segments)</option>
                <option value="slides">Slide text</option>
                <option value="code">Code</option>
              </select>
            </label>
            <label>
              Text
              <textarea value={pasteText} onChange={(event) => setPasteText(event.target.value)} rows={6} maxLength={1_000_000} required />
            </label>
            <button className="quiet-button" disabled={uploading || !pasteTitle.trim() || !pasteText.trim()}>
              Add pasted text
            </button>
          </form>
          {error && (
            <div className="rag-inline-error">
              <ErrorState message={error} />
            </div>
          )}
        </section>

        <section className="rag-panel resource-list-panel">
          <div className="rag-panel-heading">
            <span className="eyebrow">YOUR LIBRARY</span>
            <h2>
              Indexed resources <span className="resource-count">{resources.length}</span>
            </h2>
            <button className="quiet-button" onClick={() => void reindex()}>
              Re-index
            </button>
          </div>
          {notice && (
            <p role="status" className="notes-hint">
              {notice}
            </p>
          )}
          {loading ? (
            <LoadingState label="Loading resources" />
          ) : resources.length ? (
            <div className="resource-list">
              {resources.map((resource) => (
                <article className="resource-card" id={`resource-${resource.id}`} key={resource.id}>
                  <span className={`resource-type type-${resource.source_type}`}>{resource.source_type}</span>
                  <div className="resource-card-main">
                    <h3>
                      <button className="link-button" onClick={() => setDetail({ id: resource.id, chunk: null, bound: null })}>
                        {resource.title}
                      </button>
                    </h3>
                    <p>
                      {resource.filename} · {resource.chunk_count} chunks ·{" "}
                      {resource.status === "ready"
                        ? new Date(resource.created_at).toLocaleDateString()
                        : resource.status === "indexing"
                          ? "indexing…"
                          : "indexing failed"}
                    </p>
                  </div>
                  <button className="quiet-button danger-button" onClick={() => void remove(resource)} aria-label={`Delete ${resource.title}`}>
                    Delete
                  </button>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState title="No resources yet" description="Upload notes, transcripts, PDFs, slide text, or code to add grounded sources for the tutor." />
          )}
          <div className="resource-tutor-link">
            <Link href="/tutor">Ask a question grounded in these resources →</Link>
          </div>
        </section>
        {detailResource && (
          <ResourceDetail
            resource={detailResource}
            focusChunk={detail?.chunk ?? null}
            bound={detail?.bound ?? null}
            onClose={() => {
              setDetail(null);
              window.history.replaceState(null, "", "/resources");
            }}
          />
        )}
      </div>
    </AppShell>
  );
}
