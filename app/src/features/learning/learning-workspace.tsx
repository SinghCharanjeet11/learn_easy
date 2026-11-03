"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { errorMessage } from "@/lib/http";
import { learningApi, type AssessmentCard, type LearningHome } from "./api";

function revisitLocation(value: Record<string, unknown>) {
  return {
    type: typeof value.type === "string" ? value.type : "material",
    path: typeof value.path === "string" ? value.path : "/learning",
    regionId: typeof value.region_id === "string" ? value.region_id : "",
  };
}

export function LearningWorkspace() {
  const [home, setHome] = useState<LearningHome | null>(null);
  const [assessments, setAssessments] = useState<AssessmentCard[]>([]);
  const [assessmentId, setAssessmentId] = useState(0);
  const [response, setResponse] = useState("");
  const [kind, setKind] = useState<"quiz" | "teach_back">("quiz");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [misconceptions, setMisconceptions] = useState<Record<string, { misconception: string; follow_up: string }>>({});

  useEffect(() => {
    let active = true;
    void Promise.all([learningApi.home(), learningApi.assessments()])
      .then(([next, cards]) => {
        if (active) {
          setHome(next);
          setAssessments(cards);
          setAssessmentId(cards[0]?.id ?? 0);
        }
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Learning evidence is unavailable");
      });
    return () => {
      active = false;
    };
  }, []);

  const selected = assessments.find((item) => item.id === assessmentId) ?? assessments[0];
  const titles: Record<string, string> = Object.fromEntries((home?.concepts ?? []).map((concept) => [concept.id, concept.title]));
  async function submit() {
    if (!selected || !response.trim()) return;
    setBusy(true);
    setError("");
    try {
      const result = await learningApi.submit({ concept_id: selected.concept_id, assessment_id: selected.id, kind, response });
      setFeedback(`${result.feedback} Evidence state: ${result.evidence_state.replaceAll("_", " ")}.`);
      setResponse("");
      const next = await learningApi.home();
      setHome(next);
    } catch (reason) {
      setError(errorMessage(reason, "Assessment could not be submitted"));
    } finally {
      setBusy(false);
    }
  }

  async function checkMisconception(conceptId: string) {
    try {
      const item = await learningApi.misconception(conceptId);
      if (item) setMisconceptions((current) => ({ ...current, [conceptId]: item }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Misconception catalog is unavailable");
    }
  }

  return (
    <AppShell>
      <header className="page-header">
        <div className="welcome-row">
          <span className="eyebrow">ADAPTIVE LEARNING</span>
          <span className="demo-badge">EVIDENCE-BASED</span>
        </div>
        <h1>My learning</h1>
        <p>Progress states use assessment evidence only. Time spent and page views do not change mastery.</p>
      </header>
      {error && <ErrorState message={error} />}
      {!home ? (
        <LoadingState label="Loading learning evidence" />
      ) : (
        <div className="learning-layout">
          <section className="panel">
            <h2>Concepts and evidence</h2>
            {home.concepts.length ? (
              <ul className="concept-list">
                {home.concepts.map((concept) => (
                  <li key={concept.id}>
                    <div className="concept-heading">
                      <strong>{concept.title}</strong>
                      <span className={`evidence-state state-${concept.state}`}>{concept.state.replaceAll("_", " ")}</span>
                    </div>
                    <p>{concept.description}</p>
                    <small>{concept.explanation}</small>
                    {concept.evidence.map((item) => (
                      <div className="evidence-row" key={item.id}>
                        <span>
                          {item.kind.replaceAll("_", " ")} · {Math.round(item.score * 100)}%
                        </span>
                        <span>{new Date(item.created_at).toLocaleString()}</span>
                        <small>{item.explanation}</small>
                      </div>
                    ))}
                    <button className="quiet-button" onClick={() => void checkMisconception(concept.id)}>
                      Check known misconceptions
                    </button>
                    {misconceptions[concept.id] && (
                      <div className="misconception-followup">
                        <strong>Known misconception:</strong> {misconceptions[concept.id].misconception}
                        <p>Targeted follow-up: {misconceptions[concept.id].follow_up}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState title="No concepts yet" description="Finish a quiz, prediction, teach-back, or interview response to start an evidence record." />
            )}
          </section>
          <aside className="learning-side">
            <section className="panel">
              <h2>Quick assessment</h2>
              {selected ? (
                <>
                  <label className="learning-label">
                    Prompt
                    <select value={selected.id} onChange={(event) => setAssessmentId(Number(event.target.value))}>
                      {assessments.map((item) => (
                        <option key={item.id} value={item.id}>
                          {titles[item.concept_id] ?? item.concept_id}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p className="assessment-prompt">{kind === "teach_back" ? `Teach back: ${selected.prompt}` : selected.prompt}</p>
                  <label className="learning-label">
                    Response type
                    <select value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
                      <option value="quiz">Short quiz</option>
                      <option value="teach_back">Teach back</option>
                    </select>
                  </label>
                  <textarea
                    value={response}
                    onChange={(event) => setResponse(event.target.value)}
                    placeholder="Explain your reasoning in your own words."
                    rows={5}
                  />
                  <button className="primary-button" disabled={busy || !response.trim()} onClick={() => void submit()}>
                    {busy ? "Checking…" : "Submit evidence"}
                  </button>
                  {feedback && (
                    <p className="assessment-feedback" role="status">
                      {feedback}
                    </p>
                  )}
                </>
              ) : (
                <EmptyState title="Assessments unavailable" description="Seed the learning migration to load the starter rubrics." />
              )}
            </section>
            <section className="panel">
              <h2>Smallest useful revisit</h2>
              {home.recommendations.length ? (
                <ul className="recommendation-list">
                  {home.recommendations.map((item) => {
                    const revisit = revisitLocation(item.revisit);
                    return (
                      <li key={item.evidence_id}>
                        <strong>{item.title}</strong>
                        <p>{item.reason}</p>
                        <small>
                          Revisit: {revisit.type} · {revisit.path}
                          {revisit.regionId ? ` · ${revisit.regionId}` : ""}
                        </small>
                        <Link href={revisit.path}>Open suggested material</Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState
                  title="No revision recommendations"
                  description="Recommendations appear when stored assessment evidence shows a concept to revisit."
                />
              )}
            </section>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
