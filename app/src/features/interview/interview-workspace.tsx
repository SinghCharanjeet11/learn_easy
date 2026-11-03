"use client";

import { useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { learningApi, type InterviewSession } from "@/features/learning/api";

export function InterviewWorkspace() {
  const [role, setRole] = useState("Software Engineer");
  const [customRole, setCustomRole] = useState("");
  const [useCustomRole, setUseCustomRole] = useState(false);
  const [session, setSession] = useState<InterviewSession | null>(null);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    setBusy(true); setError("");
    const targetRole = useCustomRole ? customRole.trim() : role;
    try { setSession(await learningApi.startInterview(targetRole)); setAnswer(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Interview could not start"); }
    finally { setBusy(false); }
  }

  async function submit() {
    if (!session || !answer.trim()) return;
    setBusy(true); setError("");
    try { const updated = await learningApi.answerInterview(session.id, session.answers.length, answer); setSession(updated); setAnswer(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Answer could not be saved"); }
    finally { setBusy(false); }
  }

  const currentIndex = session?.answers.length ?? 0;
  const currentQuestion = session?.questions[currentIndex];
  const prompt = currentQuestion && typeof currentQuestion.prompt === "string" ? currentQuestion.prompt : "Interview question";
  const dimensions = session?.scorecard.dimensions as Record<string, number> | undefined;
  const weakConcepts = session?.scorecard.weak_concepts as string[] | undefined;

  return <AppShell><header className="page-header"><div className="welcome-row"><span className="eyebrow">MOCK INTERVIEW</span><span className="demo-badge">PRACTICE · DEMO</span></div><h1>Interview practice</h1><p>Practice feedback is a learning aid, not an objective credential or hiring assessment.</p></header>
    {error && <ErrorState message={error} />}
    {!session && <section className="panel interview-start"><h2>Choose a target role</h2><label className="learning-label">Role<select value={useCustomRole ? "custom" : role} onChange={(event) => { if (event.target.value === "custom") setUseCustomRole(true); else { setUseCustomRole(false); setRole(event.target.value); } }}><option>Software Engineer</option><option>Frontend Developer</option><option>Backend Developer</option><option>Data Scientist</option><option>Product Manager</option><option value="custom">Custom role…</option></select></label>{useCustomRole && <label className="learning-label">Custom role<input value={customRole} onChange={(event) => setCustomRole(event.target.value)} maxLength={160} /></label>}<button className="primary-button" disabled={busy || (useCustomRole ? customRole.trim().length < 2 : role.trim().length < 2)} onClick={() => void start()}>{busy ? "Preparing…" : "Start practice"}</button></section>}
    {session && <div className="interview-layout"><section className="panel"><div className="welcome-row"><h2>{session.target_role}</h2><span className="evidence-state">{session.mode.toUpperCase()} · {session.status}</span></div>
      {currentQuestion ? <><p className="assessment-prompt">Question {currentIndex + 1}: {prompt}</p><label className="learning-label">Your answer<textarea value={answer} onChange={(event) => setAnswer(event.target.value)} rows={8} placeholder="Explain your approach and reasoning." /></label><button className="primary-button" disabled={busy || !answer.trim()} onClick={() => void submit()}>{busy ? "Saving answer…" : "Submit answer"}</button></> : <EmptyState title="Practice session complete" description="Your rubric scorecard is based on the answers stored in this session." />}
      <ol className="interview-question-list">{session.questions.map((question, index) => <li key={`${String(question.concept_id)}-${index}`} className={index < currentIndex ? "question-complete" : ""}>{typeof question.prompt === "string" ? question.prompt : "Interview question"}</li>)}</ol>
    </section><aside className="panel"><h2>Practice scorecard</h2>{dimensions ? <><p>Observed rubric scores from submitted responses:</p><ul className="scorecard-list">{Object.entries(dimensions).map(([dimension, score]) => <li key={dimension}><span>{dimension}</span><strong>{Math.round(score * 100)}%</strong></li>)}</ul><p className="muted">Scores describe this practice response only.</p></> : <EmptyState title="No answers scored yet" description="Submit an answer to see correctness, clarity, and depth rubric feedback." />}{weakConcepts?.map((concept) => <p className="weak-link" key={concept}>Revisit <Link href="/learning">{concept}</Link> based on this answer.</p>)}</aside></div>}
  </AppShell>;
}
