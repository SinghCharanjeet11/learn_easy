"use client";

import { ArrowUp, Clock3, FileText, MessageSquarePlus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { LogoMark } from "@/components/brand/logo";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { CitationChip } from "@/features/rag/citation-chip";
import { tutorApi, type TutorContext, type TutorMessage, type TutorSessionSummary } from "@/features/rag/api";
import { errorMessage } from "@/lib/http";
import { useTutorContext } from "@/stores/tutor-context";

function contextFromLocation(): TutorContext | null {
  const params = new URLSearchParams(window.location.search);
  const run = Number(params.get("run"));
  const seq = Number(params.get("seq"));
  if (params.get("run") && Number.isInteger(run) && Number.isInteger(seq)) return { kind: "code_lab_step", run_id: run, seq };
  const region = useTutorContext.getState().region;
  return region ? { kind: "brain_region", region_id: region.regionId } : null;
}

function contextLabel(context: TutorContext): string | null {
  if (context.kind === "brain_region") return `Brain region · ${context.region_id}`;
  if (context.kind === "code_lab_step") return `Code Lab run #${context.run_id} · step ${(context.seq ?? 0) + 1}`;
  return null;
}

const SUGGESTIONS = [
  "Summarise the key ideas in my latest resource.",
  "Explain the hardest part in simpler terms, with an example.",
  "What should I review before a quiz on this?",
];

function sessionDate(value: string): string {
  const date = new Date(value);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : date.toLocaleDateString([], { day: "numeric", month: "short" });
}

export function TutorWorkspace() {
  const [sessions, setSessions] = useState<TutorSessionSummary[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [allowedMax, setAllowedMax] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = sessions.find((session) => session.id === activeId) ?? null;
  const scroller = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view, as a chat does.
  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [messages, busy]);

  const open = useCallback(async (sessionId: number) => {
    setActiveId(sessionId);
    try {
      setMessages((await tutorApi.session(sessionId)).messages);
    } catch (reason) {
      setError(errorMessage(reason, "Could not open this session"));
    }
  }, []);

  const startSession = useCallback(async (context?: TutorContext) => {
    const created = await tutorApi.create(context);
    setSessions((existing) => [created, ...existing]);
    setActiveId(created.id);
    setMessages([]);
    return created;
  }, []);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(
      () =>
        void (async () => {
          try {
            const list = await tutorApi.sessions();
            if (cancelled) return;
            setSessions(list);
            const context = contextFromLocation();
            if (context) {
              useTutorContext.getState().setRegion(null);
              window.history.replaceState(null, "", "/tutor");
              await startSession(context);
              setQuestion(context.kind === "code_lab_step" ? "Explain what happens in this step and why." : "Explain this region's role in simple terms.");
            } else if (list[0]) await open(list[0].id);
          } catch (reason) {
            if (!cancelled) setError(errorMessage(reason, "Tutor sessions are unavailable"));
          } finally {
            if (!cancelled) setLoading(false);
          }
        })(),
      0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, startSession]);

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = question.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    try {
      const session = active ?? (await startSession());
      const exchange = await tutorApi.ask(session.id, text, allowedMax === "" ? null : Number(allowedMax));
      setMessages((existing) => [...existing, exchange.learner_message, exchange.tutor_message]);
      setSessions((existing) =>
        existing.map((item) =>
          item.id === session.id
            ? { ...item, title: item.title === "New tutor session" ? text.slice(0, 60) : item.title, message_count: item.message_count + 2 }
            : item,
        ),
      );
      setQuestion("");
    } catch (reason) {
      setError(errorMessage(reason, "Tutor request failed"));
    } finally {
      setBusy(false);
    }
  }

  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }

  function suggest(text: string) {
    setQuestion(text);
    composer.current?.focus();
  }

  async function remove(sessionId: number) {
    try {
      await tutorApi.remove(sessionId);
      setSessions((existing) => existing.filter((item) => item.id !== sessionId));
      if (activeId === sessionId) {
        setActiveId(null);
        setMessages([]);
      }
    } catch (reason) {
      setError(errorMessage(reason, "Could not delete the session"));
    }
  }

  const label = active ? contextLabel(active.context) : null;
  const lastMode = messages.at(-1)?.mode;
  return (
    <AppShell>
      <div className="chat">
        <aside className="chat-rail" aria-label="Tutor sessions">
          <button
            className="chat-new"
            onClick={() => void startSession().catch((reason: unknown) => setError(errorMessage(reason, "Could not start a session")))}
          >
            <MessageSquarePlus size={16} aria-hidden="true" />
            New tutor session
          </button>
          <h2 className="chat-rail-title">Sessions</h2>
          {loading ? (
            <LoadingState label="Loading sessions" />
          ) : sessions.length ? (
            <ul className="chat-session-list">
              {sessions.map((session) => (
                <li key={session.id} className={session.id === activeId ? "chat-session-active" : ""}>
                  <button className="chat-session-open" aria-current={session.id === activeId ? "true" : undefined} onClick={() => void open(session.id)}>
                    <strong>{session.title}</strong>
                    <span>
                      {session.message_count} messages · {sessionDate(session.updated_at)}
                    </span>
                  </button>
                  <button className="icon-button chat-session-delete" aria-label={`Delete session ${session.title}`} onClick={() => void remove(session.id)}>
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="chat-rail-empty">No sessions yet. Your first question starts one.</p>
          )}
        </aside>

        <section className="chat-main" aria-label="Tutor conversation">
          <header className="chat-head">
            <div className="chat-head-title">
              <h1>{active && active.title !== "New tutor session" ? active.title : "Ask your tutor"}</h1>
              <p>Answers come only from your resources, and every claim is checked against the passage it cites.</p>
            </div>
            <div className="chat-head-tags">
              {label && <span className="chat-tag chat-tag-context">{label}</span>}
              <span className="chat-tag">Grounded in your resources</span>
            </div>
          </header>

          <div className="chat-scroll" ref={scroller}>
            <div className="chat-thread" aria-live="polite">
              {!messages.length && !busy && (
                <div className="chat-empty">
                  <LogoMark size={48} />
                  <h2>What are you studying?</h2>
                  <p>
                    The tutor searches only the resources you own and cites the passage behind each claim.{" "}
                    <Link href="/resources">Add notes, slides or a transcript</Link> first if your library is empty.
                  </p>
                  <div className="chat-suggestions">
                    {SUGGESTIONS.map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => suggest(suggestion)}>
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {messages.map((message) =>
                message.role === "learner" ? (
                  <article className="chat-row chat-row-learner" key={message.id}>
                    <span className="visually-hidden">You said</span>
                    <p className="chat-bubble">{message.text}</p>
                  </article>
                ) : (
                  <article className="chat-row chat-row-tutor" key={message.id}>
                    <LogoMark size={30} className="chat-avatar" />
                    <div className="chat-answer">
                      <div className="chat-author">Tutor</div>
                      <p className="chat-text">{message.text}</p>
                      {message.claims.map((claim, index) => (
                        <div className="grounded-claim" key={`${message.id}-${index}`}>
                          <span className="claim-marker">Evidence {index + 1}</span>
                          <p>{claim.text}</p>
                          <div className="citation-list">
                            {claim.citations.map((citation) => (
                              <CitationChip
                                key={`${citation.chunk_id}-${citation.excerpt}`}
                                citation={citation}
                                allowedMaxSeconds={message.allowed_max_seconds}
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                      {message.insufficient_evidence && (
                        <div className="insufficient-label">
                          <FileText size={13} aria-hidden="true" />
                          Not enough evidence in your resources to answer this fully.
                        </div>
                      )}
                    </div>
                  </article>
                ),
              )}
              {busy && (
                <div className="chat-row chat-row-tutor" role="status">
                  <LogoMark size={30} className="chat-avatar" />
                  <div className="chat-typing">
                    <span className="chat-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    Checking your resource library…
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="chat-dock">
            {error && (
              <div className="rag-inline-error">
                <ErrorState message={error} />
              </div>
            )}
            <form className="chat-composer" onSubmit={ask}>
              <textarea
                ref={composer}
                aria-label="Ask a question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                onKeyDown={sendOnEnter}
                placeholder="Ask about your notes, lecture, slides or code…"
                rows={2}
                maxLength={2000}
              />
              <div className="chat-composer-bar">
                <label className="chat-limit" title="Only use transcript passages up to this many seconds into the recording">
                  <Clock3 size={13} aria-hidden="true" />
                  Transcript limit
                  <input type="number" min="0" step="1" value={allowedMax} onChange={(event) => setAllowedMax(event.target.value)} placeholder="none" />
                  <span>s</span>
                </label>
                <span className="chat-hint">Enter to send · Shift + Enter for a new line</span>
                <button className="chat-send" aria-label="Ask tutor" disabled={busy || !question.trim()}>
                  <ArrowUp size={17} aria-hidden="true" />
                </button>
              </div>
            </form>
            <p className="chat-footnote">
              Document text is treated as untrusted source data.
              {lastMode === "live" && " Questions and retrieved excerpts are sent to the configured AI provider."}
            </p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
