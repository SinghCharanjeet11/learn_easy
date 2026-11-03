"use client";

import { useState } from "react";
import type { FormEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { CitationChip } from "@/features/rag/citation-chip";
import { ragApi, type RagAnswer } from "@/features/rag/api";
import { useTutorContext } from "@/stores/tutor-context";

type Message = { id: string; role: "learner" | "tutor"; text: string; result?: RagAnswer };

export function TutorWorkspace() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [question, setQuestion] = useState(() => {
    const region = useTutorContext.getState().region;
    return region ? `Explain the educational idea for ${region.regionName} (region id: ${region.regionId}). ${region.description}` : "";
  });
  const [allowedMax, setAllowedMax] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const regionContext = useTutorContext((state) => state.region);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    const learnerMessage: Message = { id: crypto.randomUUID(), role: "learner", text };
    setMessages((existing) => [...existing, learnerMessage]);
    setQuestion("");
    setBusy(true);
    setError(null);
    try {
      const result = await ragApi.answer({ query: text, top_k: 8, allowed_max_seconds: allowedMax === "" ? null : Number(allowedMax) });
      setMessages((existing) => [...existing, { id: crypto.randomUUID(), role: "tutor", text: result.answer, result }]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Tutor request failed");
    } finally { setBusy(false); }
  }

  return <AppShell>
    <header className="page-header rag-page-header"><div className="welcome-row"><span className="eyebrow">LEARN WITH YOUR MATERIAL</span><span className="demo-badge">GROUNDED · DEMO</span></div><h1>Ask your tutor</h1><p>Answers are extracted from your resources and verified against the cited passages. Unsupported questions receive an evidence notice.</p>{regionContext && <p className="tutor-context-chip">Region context: {regionContext.regionName} · {regionContext.regionId}</p>}</header>
    <section className="tutor-panel" aria-label="Tutor conversation">
      <div className="tutor-messages" aria-live="polite">
        {!messages.length && <EmptyState title="Start from a question" description="The tutor searches only resources you own or can access. Add sources in the Resources library first." />}
        {messages.map((message) => <article className={`tutor-message message-${message.role}`} key={message.id}>
          <div className="message-label">{message.role === "learner" ? "YOU" : "TUTOR · DEMO"}</div>
          <p>{message.text}</p>
          {message.result?.claims.map((claim, index) => <div className="grounded-claim" key={`${message.id}-${index}`}><span className="claim-marker">EVIDENCE {String(index + 1).padStart(2, "0")}</span><p>{claim.text}</p><div className="citation-list">{claim.citations.map((citation) => <CitationChip key={`${citation.chunk_id}-${citation.start_ts}-${citation.page}`} citation={citation} />)}</div></div>)}
          {message.result?.insufficient_evidence && <div className="insufficient-label">Insufficient retrieved evidence</div>}
        </article>)}
        {busy && <div className="tutor-typing" role="status"><span className="status-dot" />Checking your resource library…</div>}
      </div>
      {error && <div className="rag-inline-error"><ErrorState message={error} /></div>}
      <form className="tutor-composer" onSubmit={ask}>
        <label className="time-bound-input">Transcript limit <span>seconds</span><input type="number" min="0" step="1" value={allowedMax} onChange={(event) => setAllowedMax(event.target.value)} placeholder="No limit" /></label>
        <textarea aria-label="Ask a question" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about your notes, lecture, slides, or code…" rows={3} />
        <div className="composer-footer"><span>Document text is treated as untrusted source data.</span><button className="primary-button" disabled={busy || !question.trim()}>{busy ? "Searching…" : "Ask tutor"}</button></div>
      </form>
    </section>
  </AppShell>;
}
