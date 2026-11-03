"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { learningApi, type InterviewSession, type LearningSession } from "@/features/learning/api";
import { errorMessage } from "@/lib/http";

const DOMAIN_LABELS: Record<string, string> = { dsa: "Data structures", neuro: "Neuroscience", general: "General" };
const ROLES = ["Software Engineer", "Frontend Developer", "Backend Developer", "Data Scientist", "Product Manager"];

export function InterviewWorkspace() {
  const [role, setRole] = useState(ROLES[0]);
  const [customRole, setCustomRole] = useState("");
  const [useCustomRole, setUseCustomRole] = useState(false);
  const [domains, setDomains] = useState<string[]>([]);
  const [chosenDomains, setChosenDomains] = useState<string[]>([]);
  const [history, setHistory] = useState<LearningSession[]>([]);
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const open = useCallback(async (sessionId: number) => {
    setError("");
    try {
      setSession(await learningApi.interview(sessionId));
      setAnswer("");
    } catch (reason) {
      setError(errorMessage(reason, "Could not open that session"));
    }
  }, []);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      Promise.all([learningApi.domains(), learningApi.interviews()])
        .then(([available, sessions]) => {
          if (!active) return;
          setDomains(available);
          setChosenDomains(available.includes("dsa") ? ["dsa"] : available);
          setHistory(sessions);
        })
        .catch((reason: unknown) => {
          if (active) setError(errorMessage(reason, "Interview practice is unavailable"));
        });
      const requested = Number(new URLSearchParams(window.location.search).get("session"));
      if (requested) void open(requested);
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open]);

  async function start() {
    setBusy(true);
    setError("");
    try {
      const created = await learningApi.startInterview(useCustomRole ? customRole.trim() : role, chosenDomains);
      setSession(created);
      setAnswer("");
      setHistory((existing) => [
        { id: created.id, target_role: created.target_role, status: created.status, created_at: created.created_at, mode: created.mode },
        ...existing,
      ]);
    } catch (reason) {
      setError(errorMessage(reason, "Interview could not start"));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!session || !answer.trim()) return;
    setBusy(true);
    setError("");
    try {
      const updated = await learningApi.answerInterview(session.id, session.answers.length, answer);
      setSession(updated);
      setAnswer("");
      setHistory((existing) => existing.map((item) => (item.id === updated.id ? { ...item, status: updated.status } : item)));
    } catch (reason) {
      setError(errorMessage(reason, "Answer could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  const currentIndex = session?.answers.length ?? 0;
  const currentQuestion = session?.questions[currentIndex];
  const prompt = currentQuestion && typeof currentQuestion.prompt === "string" ? currentQuestion.prompt : "Interview question";
  const dimensions = session?.scorecard.dimensions as Record<string, number> | undefined;
  const weakConcepts = session?.scorecard.weak_concepts as string[] | undefined;
  const roleValid = useCustomRole ? customRole.trim().length >= 2 : role.length >= 2;

  return (
    <AppShell>
      <header className="page-header">
        <div className="welcome-row">
          <span className="eyebrow">MOCK INTERVIEW</span>
          <span className="demo-badge">PRACTICE</span>
        </div>
        <h1>Interview practice</h1>
        <p>Practice feedback is a learning aid, not an objective credential or hiring assessment.</p>
      </header>
      {error && <ErrorState message={error} />}
      {!session ? (
        <div className="interview-layout">
          <section className="panel interview-start">
            <h2>Choose a target role</h2>
            <label className="learning-label">
              Role
              <select
                value={useCustomRole ? "custom" : role}
                onChange={(event) => {
                  if (event.target.value === "custom") setUseCustomRole(true);
                  else {
                    setUseCustomRole(false);
                    setRole(event.target.value);
                  }
                }}
              >
                {ROLES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
                <option value="custom">Custom role…</option>
              </select>
            </label>
            {useCustomRole && (
              <label className="learning-label">
                Custom role
                <input value={customRole} onChange={(event) => setCustomRole(event.target.value)} maxLength={160} />
              </label>
            )}
            <fieldset className="domain-picker">
              <legend>Topics to practise</legend>
              {domains.map((domain) => (
                <label key={domain}>
                  <input
                    type="checkbox"
                    checked={chosenDomains.includes(domain)}
                    onChange={(event) =>
                      setChosenDomains((existing) => (event.target.checked ? [...existing, domain] : existing.filter((item) => item !== domain)))
                    }
                  />{" "}
                  {DOMAIN_LABELS[domain] ?? domain}
                </label>
              ))}
            </fieldset>
            <button className="primary-button" disabled={busy || !roleValid || !chosenDomains.length} onClick={() => void start()}>
              {busy ? "Preparing…" : "Start practice"}
            </button>
          </section>
          <aside className="panel">
            <h2>Past sessions</h2>
            {history.length ? (
              <ul className="dashboard-list">
                {history.map((item) => (
                  <li key={item.id}>
                    <button className="link-button" onClick={() => void open(item.id)}>
                      <strong>{item.target_role}</strong>
                      <span>{item.status.replaceAll("_", " ")}</span>
                      <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleDateString()}</time>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No sessions yet" description="Your interview sessions will be listed here so you can resume them." />
            )}
          </aside>
        </div>
      ) : (
        <div className="interview-layout">
          <section className="panel">
            <div className="welcome-row">
              <h2>{session.target_role}</h2>
              <span className="evidence-state">{session.status.replaceAll("_", " ")}</span>
            </div>
            {currentQuestion ? (
              <>
                <p className="assessment-prompt">
                  Question {currentIndex + 1}: {prompt}
                </p>
                <label className="learning-label">
                  Your answer
                  <textarea
                    value={answer}
                    onChange={(event) => setAnswer(event.target.value)}
                    rows={8}
                    maxLength={10000}
                    placeholder="Explain your approach and reasoning."
                  />
                </label>
                <button className="primary-button" disabled={busy || !answer.trim()} onClick={() => void submit()}>
                  {busy ? "Saving answer…" : "Submit answer"}
                </button>
              </>
            ) : (
              <EmptyState title="Practice session complete" description="Your rubric scorecard is based on the answers stored in this session." />
            )}
            <ol className="interview-question-list">
              {session.questions.map((question, index) => (
                <li key={`${String(question.concept_id)}-${index}`} className={index < currentIndex ? "question-complete" : ""}>
                  {typeof question.prompt === "string" ? question.prompt : "Interview question"}
                </li>
              ))}
            </ol>
            <button className="quiet-button" onClick={() => setSession(null)}>
              Back to sessions
            </button>
          </section>
          <aside className="panel">
            <h2>Practice scorecard</h2>
            {dimensions ? (
              <>
                <p>Observed rubric scores from submitted responses:</p>
                <ul className="scorecard-list">
                  {Object.entries(dimensions).map(([dimension, score]) => (
                    <li key={dimension}>
                      <span>{dimension}</span>
                      <strong>{Math.round(score * 100)}%</strong>
                    </li>
                  ))}
                </ul>
                <p className="muted">Scores describe this practice response only.</p>
              </>
            ) : (
              <EmptyState title="No answers scored yet" description="Submit an answer to see correctness, clarity, and depth rubric feedback." />
            )}
            {weakConcepts?.map((concept) => (
              <p className="weak-link" key={concept}>
                Revisit <Link href="/learning">{concept}</Link> based on this answer.
              </p>
            ))}
          </aside>
        </div>
      )}
    </AppShell>
  );
}
