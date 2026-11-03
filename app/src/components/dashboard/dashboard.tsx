"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/states";
import { learningApi, type LearningHome, type LearningSession } from "@/features/learning/api";
import { notesApi, type RecentNote } from "@/features/notes/api";
import { api } from "@/lib/api";
import { useSessionStore } from "@/stores/session";

function readCsrfCookie() {
  return document.cookie.split("; ").find((cookie) => cookie.startsWith("csrf_token="))?.split("=").slice(1).join("=") ?? "";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export function Dashboard() {
  const user = useSessionStore((state) => state.user);
  const csrfToken = useSessionStore((state) => state.csrfToken);
  const setSession = useSessionStore((state) => state.setSession);
  const clearSession = useSessionStore((state) => state.clearSession);
  const [loading, setLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [learning, setLearning] = useState<LearningHome | null>(null);
  const [notes, setNotes] = useState<RecentNote[]>([]);
  const [sessions, setSessions] = useState<LearningSession[]>([]);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const currentUser = await api.me();
        if (!active) return;
        setSession(currentUser, readCsrfCookie());
        const [home, recentNotes, recentSessions] = await Promise.all([
          learningApi.home(),
          notesApi.recent(),
          learningApi.recentSessions(),
        ]);
        if (!active) return;
        setLearning(home);
        setNotes(recentNotes.slice(0, 4));
        setSessions(recentSessions);
      } catch (reason) {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : "Unable to load your dashboard.";
        if (message.includes("401")) {
          clearSession();
        } else {
          setDataError(message);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [clearSession, setSession]);

  const demonstrated = useMemo(() => learning?.concepts.filter((concept) => concept.state === "demonstrated").length ?? 0, [learning]);
  const nextConcept = useMemo(() => {
    if (!learning) return null;
    const recommended = learning.recommendations[0];
    return learning.concepts.find((concept) => concept.id === recommended?.concept_id)
      ?? learning.concepts.find((concept) => concept.state === "developing" || concept.state === "uncertain")
      ?? learning.concepts.find((concept) => concept.state === "not_assessed")
      ?? null;
  }, [learning]);

  async function signOut() {
    setSigningOut(true);
    setDataError(null);
    try {
      await api.logout(csrfToken ?? readCsrfCookie());
      clearSession();
      setLearning(null);
      setNotes([]);
      setSessions([]);
    } catch (reason) {
      setDataError(reason instanceof Error ? reason.message : "Unable to sign out.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <AppShell>
      <header className="page-header dashboard-header">
        <div className="welcome-row"><span className="eyebrow">LEARNING STUDIO</span><span className="demo-badge">DEMO MODE</span></div>
        <h1>{user ? `Welcome back, ${user.email.split("@")[0]}` : "Make room to understand"}</h1>
        <p>Your dashboard reflects saved notes, assessment evidence, and interview sessions.</p>
      </header>

      {loading ? <LoadingState label="Loading your learning data" /> : !user ? (
        <section className="dashboard-signin panel">
          <h2>Sign in to see your learning studio</h2>
          <p>Your notes, practice evidence, and sessions are private to your account.</p>
          <Link className="primary-button" href="/login">Sign in or create account</Link>
        </section>
      ) : (
        <div className="dashboard-content">
          {dataError && <ErrorState message={dataError} />}

          <section className="dashboard-quick-actions" aria-labelledby="quick-actions-title">
            <div><span className="eyebrow">PICK UP THE THREAD</span><h2 id="quick-actions-title">What would you like to work on?</h2></div>
            <div className="quick-action-links">
              <Link href="/tutor">Ask the tutor</Link>
              <Link href="/notes">Open Quick Notes</Link>
              <Link href="/code-lab">Run a linked list lab</Link>
              <button type="button" className="dashboard-signout" disabled={signingOut} onClick={() => void signOut()}>{signingOut ? "Signing out…" : "Sign out"}</button>
            </div>
          </section>

          <section className="dashboard-progress-grid" aria-label="Learning progress">
            <article className="dashboard-stat panel"><span className="eyebrow">CONCEPTS DEMONSTRATED</span><strong>{learning ? `${demonstrated} / ${learning.concepts.length}` : "—"}</strong><p>Based on stored assessment evidence only.</p></article>
            <article className="dashboard-stat panel"><span className="eyebrow">RECENT NOTES</span><strong>{notes.length}</strong><p>{notes.length === 1 ? "Saved note" : "Saved notes"} shown from your library.</p></article>
            <article className="dashboard-stat panel"><span className="eyebrow">PRACTICE SESSIONS</span><strong>{sessions.length}</strong><p>Recent mock interview sessions.</p></article>
          </section>

          <div className="dashboard-columns">
            <div className="dashboard-main-column">
              <section className="panel dashboard-section" aria-labelledby="continue-title">
                <div className="dashboard-section-heading"><div><span className="eyebrow">CONTINUE LEARNING</span><h2 id="continue-title">{nextConcept?.title ?? "Choose a concept to begin"}</h2></div><Link href="/learning">My Learning</Link></div>
                {nextConcept ? <><p>{nextConcept.description}</p><p className="dashboard-reason">{learning?.recommendations[0]?.reason ?? nextConcept.explanation}</p><Link className="primary-button" href="/learning">Review this concept</Link></> : <EmptyState title="No concepts to continue" description="Learning concepts will appear here when they are available." />}
              </section>

              <section className="panel dashboard-section" aria-labelledby="notes-title">
                <div className="dashboard-section-heading"><div><span className="eyebrow">QUICK NOTES</span><h2 id="notes-title">Recently updated</h2></div><Link href="/notes">View all notes</Link></div>
                {notes.length ? <ul className="dashboard-list">{notes.map((note) => <li key={note.id}><Link href="/notes"><strong>{note.title}</strong><span>{note.preview.trim().slice(0, 110) || "No raw note content yet."}</span><time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time></Link></li>)}</ul> : <EmptyState title="Your notebook is ready" description="Capture an idea or question. Raw notes save as you type." />}
              </section>

              <section className="panel dashboard-section" aria-labelledby="sessions-title">
                <div className="dashboard-section-heading"><div><span className="eyebrow">RECENT SESSIONS</span><h2 id="sessions-title">Mock interview practice</h2></div><Link href="/interview">Start practice</Link></div>
                {sessions.length ? <ul className="dashboard-list">{sessions.map((session) => <li key={session.id}><Link href="/interview"><strong>{session.target_role}</strong><span>{session.status.replaceAll("_", " ")} · {session.mode} mode</span><time dateTime={session.created_at}>{formatDate(session.created_at)}</time></Link></li>)}</ul> : <EmptyState title="No interview sessions yet" description="Start a practice interview when you are ready. Your sessions will appear here." />}
              </section>
            </div>

            <aside className="dashboard-side-column">
              <section className="panel dashboard-section" aria-labelledby="recommendations-title">
                <div className="dashboard-section-heading"><div><span className="eyebrow">RECOMMENDED NEXT</span><h2 id="recommendations-title">From your evidence</h2></div></div>
                {learning?.recommendations.length ? <ul className="dashboard-recommendations">{learning.recommendations.slice(0, 4).map((recommendation) => <li key={`${recommendation.concept_id}-${recommendation.evidence_id}`}><strong>{recommendation.title}</strong><p>{recommendation.reason}</p><Link href="/learning">Revisit {typeof recommendation.revisit.type === "string" ? recommendation.revisit.type : "concept"}</Link></li>)}</ul> : <EmptyState title="No revision recommendation" description="Recommendations appear when your assessment evidence points to a specific concept to revisit." />}
              </section>

              <section className="panel dashboard-section" aria-labelledby="labs-title">
                <div className="dashboard-section-heading"><div><span className="eyebrow">INTERACTIVE LABS</span><h2 id="labs-title">Explore by doing</h2></div></div>
                <div className="dashboard-labs"><Link href="/code-lab"><strong>Linked List Code Lab</strong><span>Predict and replay pointer events</span></Link><Link href="/learn/brain"><strong>Brain Showcase</strong><span>Explore simplified brain regions</span></Link></div>
                <p className="dashboard-note">Lab runs are not stored as recent activity yet.</p>
              </section>
            </aside>
          </div>
        </div>
      )}
    </AppShell>
  );
}
