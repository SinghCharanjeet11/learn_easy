"use client";

import { Award, ClipboardCheck, FileText, FlaskConical, LibraryBig, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { ErrorState, LoadingState } from "@/components/ui/states";
import { errorMessage } from "@/lib/http";
import { useSessionStore } from "@/stores/session";
import { activityFeed, loadDashboard, type DashboardData } from "./dashboard-data";
import { ActivityList, LoopFlow, StatTile, formatWhen, type LoopStage } from "./dashboard-parts";

const MODULE_NAMES: Record<string, string> = { "linked-list": "Linked List", stack: "Stack", queue: "Queue" };

export function Dashboard() {
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "activity">("overview");

  useEffect(() => {
    if (status !== "authenticated") return;
    let active = true;
    loadDashboard()
      .then((loaded) => {
        if (active) setData(loaded);
      })
      .catch((reason: unknown) => {
        if (active) setError(errorMessage(reason, "Unable to load your dashboard."));
      });
    return () => {
      active = false;
    };
  }, [status]);

  const activity = useMemo(() => (data ? activityFeed(data) : []), [data]);
  const name = user?.email.split("@")[0] ?? "Your";

  const stages: LoopStage[] = data
    ? [
        {
          key: "resources",
          icon: LibraryBig,
          tone: "amber",
          label: "Resources",
          count: data.totals.resources,
          detail: "lectures, slides, PDFs, code",
          href: "/resources",
          action: "Add your first resource",
        },
        {
          key: "notes",
          icon: FileText,
          tone: "rose",
          label: "Notes",
          count: data.totals.notes,
          detail: "in your own words",
          href: "/notes",
          action: "Write a note",
        },
        {
          key: "labs",
          icon: FlaskConical,
          tone: "blue",
          label: "Lab runs",
          count: data.totals.labRuns,
          detail: "deterministic traces",
          href: "/labs",
          action: "Run a lab",
        },
        {
          key: "evidence",
          icon: ClipboardCheck,
          tone: "cyan",
          label: "Evidence",
          count: data.totals.evidence,
          detail: "quizzes, predictions, teach-backs",
          href: "/learning",
          action: "Record evidence",
        },
        {
          key: "demonstrated",
          icon: Award,
          tone: "cyan",
          label: "Demonstrated",
          count: data.totals.demonstrated,
          detail: `of ${data.totals.concepts} concepts`,
          href: "/learning",
          action: "Prove a concept",
        },
      ]
    : [];
  const recommendation = data?.home.recommendations[0];
  const nextConcept = data
    ? (data.home.concepts.find((concept) => concept.id === recommendation?.concept_id) ??
      data.home.concepts.find((concept) => concept.state === "developing" || concept.state === "uncertain") ??
      data.home.concepts.find((concept) => concept.state === "not_assessed"))
    : undefined;

  return (
    <AppShell>
      <div className="db">
        <header className="db-header">
          <div className="db-title">
            <span className="db-monogram" aria-hidden="true">
              {name[0]?.toUpperCase()}
            </span>
            <div>
              <h1>{name}&rsquo;s studio</h1>
              <p>Signed in as {user?.email}. Progress here moves only when you prove something.</p>
            </div>
          </div>
          <div className="db-actions">
            <Link className="secondary-button" href="/labs">
              Open a lab
            </Link>
            <Link className="primary-button" href="/tutor">
              Ask the tutor
            </Link>
          </div>
        </header>

        <div className="db-tabs" role="tablist" aria-label="Dashboard views">
          <button role="tab" id="tab-overview" aria-selected={tab === "overview"} aria-controls="panel-overview" onClick={() => setTab("overview")}>
            Overview
          </button>
          <button role="tab" id="tab-activity" aria-selected={tab === "activity"} aria-controls="panel-activity" onClick={() => setTab("activity")}>
            Activity
          </button>
        </div>

        {error && <ErrorState message={error} />}
        {!data ? (
          !error && <LoadingState label="Loading your studio" />
        ) : tab === "activity" ? (
          <section id="panel-activity" role="tabpanel" aria-labelledby="tab-activity" className="db-panel">
            <h2>Everything you have done, newest first</h2>
            <ActivityList items={activity} />
          </section>
        ) : (
          <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview" className="db-overview">
            <section className="db-stats" aria-label="Progress">
              <StatTile
                icon={Award}
                tone="cyan"
                label="Concepts demonstrated"
                value={`${data.totals.demonstrated} / ${data.totals.concepts}`}
                caption="two kinds of evidence, each 70% or better"
              />
              <StatTile
                icon={ClipboardCheck}
                tone="blue"
                label="Evidence recorded"
                value={String(data.totals.evidence)}
                caption="quizzes, predictions, teach-backs, interviews"
              />
              <StatTile icon={FlaskConical} tone="amber" label="Lab runs" value={String(data.totals.labRuns)} caption="every step judged by the server" />
              <StatTile
                icon={MessagesSquare}
                tone="rose"
                label="Tutor sessions"
                value={String(data.totals.tutorSessions)}
                caption="answers cited from your resources"
              />
            </section>

            <section className="db-panel db-loop" aria-labelledby="loop-title">
              <div className="db-panel-heading">
                <div>
                  <h2 id="loop-title">Your learning loop</h2>
                  <p>Material flows into notes and experiments, experiments become evidence, and evidence is the only thing that marks a concept as learned.</p>
                </div>
              </div>
              <LoopFlow stages={stages} verbs={["note it", "try it", "assess it", "prove it"]} />
            </section>

            <div className="db-columns">
              <section className="db-panel" aria-labelledby="next-title">
                <div className="db-panel-heading">
                  <h2 id="next-title">Next up</h2>
                  <Link href="/learning">My learning</Link>
                </div>
                {nextConcept ? (
                  <div className="db-next">
                    <strong>{nextConcept.title}</strong>
                    <span className={`db-state state-${nextConcept.state}`}>{nextConcept.state.replaceAll("_", " ")}</span>
                    <p>{recommendation?.reason ?? nextConcept.explanation}</p>
                    <Link className="primary-button" href={typeof recommendation?.revisit.path === "string" ? recommendation.revisit.path : "/learning"}>
                      {recommendation ? "Revisit this" : "Start this concept"}
                    </Link>
                  </div>
                ) : (
                  <p className="db-empty">No concepts are available yet.</p>
                )}
              </section>

              <section className="db-panel" aria-labelledby="recent-title">
                <div className="db-panel-heading">
                  <h2 id="recent-title">Recent work</h2>
                  <button type="button" className="link-button" onClick={() => setTab("activity")}>
                    All activity
                  </button>
                </div>
                <ActivityList items={activity.slice(0, 5)} />
              </section>
            </div>

            <div className="db-columns">
              <section className="db-panel" aria-labelledby="runs-title">
                <div className="db-panel-heading">
                  <h2 id="runs-title">Lab runs</h2>
                  <Link href="/labs">All labs</Link>
                </div>
                {data.labRuns.length ? (
                  <table className="db-table">
                    <thead>
                      <tr>
                        <th scope="col">Run</th>
                        <th scope="col">Structure</th>
                        <th scope="col" className="num">
                          Events
                        </th>
                        <th scope="col">When</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.labRuns.map((run) => (
                        <tr key={run.id}>
                          <td>
                            <Link href={`/code-lab?module=${run.module_id}`}>#{run.id}</Link>
                          </td>
                          <td>{MODULE_NAMES[run.module_id] ?? run.module_id}</td>
                          <td className="num">{run.event_count}</td>
                          <td>{formatWhen(run.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="db-empty">No lab runs yet. Run a Linked List, Stack or Queue program and it will be saved here.</p>
                )}
              </section>

              <section className="db-panel" aria-labelledby="interview-title">
                <div className="db-panel-heading">
                  <h2 id="interview-title">Interview practice</h2>
                  <Link href="/interview">Start practice</Link>
                </div>
                {data.interviews.length ? (
                  <ul className="db-activity">
                    {data.interviews.map((session) => (
                      <li key={session.id}>
                        <Link href={`/interview?session=${session.id}`}>
                          <span className="db-kind tone-rose">Interview</span>
                          <span className="db-activity-title">{session.target_role}</span>
                          <span className="db-activity-detail">{session.status.replaceAll("_", " ")}</span>
                          <time dateTime={session.created_at}>{formatWhen(session.created_at)}</time>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="db-empty">No interview sessions yet. Practice answers are scored as feedback, not credentials.</p>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
