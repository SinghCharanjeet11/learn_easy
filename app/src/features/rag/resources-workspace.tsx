"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { ragApi, type LearningResource, type ResourceSource } from "@/features/rag/api";

const sourceTypes: { value: ResourceSource; label: string; accept: string }[] = [
  { value: "note", label: "Text notes", accept: ".txt,.md,text/plain,text/markdown" },
  { value: "transcript", label: "Timestamped transcript", accept: ".vtt,.srt,.json,.txt" },
  { value: "pdf", label: "PDF document", accept: ".pdf,application/pdf" },
  { value: "slides", label: "Slide text", accept: ".txt,.md,.json" },
  { value: "code", label: "Code file", accept: ".py,.js,.jsx,.ts,.tsx,.java,.go,.rs,.c,.h,.cpp,.hpp,.cs,.rb,.php,.sql,.sh,.html,.css" },
];

export function ResourcesWorkspace() {
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [sourceType, setSourceType] = useState<ResourceSource>("note");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function refresh() {
    try { setResources(await ragApi.list()); setError(null); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Resources are unavailable"); }
    finally { setLoading(false); }
  }

  useEffect(() => { const timer = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(timer); }, []);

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
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Upload failed"); }
    finally { setUploading(false); }
  }

  async function remove(resource: LearningResource) {
    try { await ragApi.remove(resource.id); setResources((existing) => existing.filter((item) => item.id !== resource.id)); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Could not delete resource"); }
  }

  const selected = sourceTypes.find((source) => source.value === sourceType) ?? sourceTypes[0];

  return <AppShell>
    <header className="page-header rag-page-header"><div className="welcome-row"><span className="eyebrow">LEARNING LIBRARY</span><span className="demo-badge">DEMO EMBEDDINGS</span></div><h1>Your learning resources</h1><p>Upload course material to ground tutor answers. Files are private to your account.</p></header>
    <div className="resource-layout">
      <section className="rag-panel">
        <div className="rag-panel-heading"><span className="eyebrow">ADD SOURCE</span><h2>Bring in material to study</h2></div>
        <form className="resource-upload-form" onSubmit={upload}>
          <label>Resource type<select value={sourceType} onChange={changeSource}>{sourceTypes.map((source) => <option key={source.value} value={source.value}>{source.label}</option>)}</select></label>
          <label>Display title <span className="optional-label">OPTIONAL</span><input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Use the filename if blank" maxLength={240} /></label>
          <label className="upload-dropzone"><span className="upload-icon">↑</span><strong>{file?.name ?? "Choose a file to upload"}</strong><span>Up to 10 MB · Your original file is not stored</span><input ref={fileInputRef} type="file" accept={selected.accept} required onChange={(event) => setFile(event.target.files?.[0] ?? null)} /></label>
          <button className="primary-button" disabled={!file || uploading}>{uploading ? "Extracting and indexing…" : "Upload resource"}</button>
        </form>
        {error && <div className="rag-inline-error"><ErrorState message={error} /></div>}
      </section>

      <section className="rag-panel resource-list-panel">
        <div className="rag-panel-heading"><span className="eyebrow">YOUR LIBRARY</span><h2>Indexed resources <span className="resource-count">{resources.length}</span></h2></div>
        {loading ? <LoadingState label="Loading resources" /> : resources.length ? <div className="resource-list">{resources.map((resource) => <article className="resource-card" id={`resource-${resource.id}`} key={resource.id}>
          <span className={`resource-type type-${resource.source_type}`}>{resource.source_type}</span><div className="resource-card-main"><h3>{resource.title}</h3><p>{resource.filename} · {resource.chunk_count} chunks · {new Date(resource.created_at).toLocaleDateString()}</p></div><button className="quiet-button danger-button" onClick={() => void remove(resource)} aria-label={`Delete ${resource.title}`}>Delete</button>
        </article>)}</div> : <EmptyState title="No resources yet" description="Upload notes, transcripts, PDFs, slide text, or code to add grounded sources for the tutor." />}
        <div className="resource-tutor-link"><Link href="/tutor">Ask a question grounded in these resources →</Link></div>
      </section>
    </div>
  </AppShell>;
}
