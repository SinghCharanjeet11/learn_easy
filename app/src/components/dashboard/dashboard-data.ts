import { codeLabApi } from "@/features/code-lab/api";
import type { LabRunSummary } from "@/features/code-lab/types";
import { learningApi, type LearningHome, type LearningSession } from "@/features/learning/api";
import { notesApi, type RecentNote } from "@/features/notes/api";
import { tutorApi, type TutorSessionSummary } from "@/features/rag/api";
import { httpWithHeaders } from "@/lib/http";

export type DashboardData = {
  home: LearningHome;
  notes: RecentNote[];
  interviews: LearningSession[];
  tutorSessions: TutorSessionSummary[];
  labRuns: LabRunSummary[];
  totals: { notes: number; resources: number; labRuns: number; tutorSessions: number; evidence: number; demonstrated: number; concepts: number };
};

/** Lists return their full size in X-Total-Count, so a one-row request gives an exact total. */
async function total(path: string): Promise<number> {
  const { headers } = await httpWithHeaders<unknown[]>(path);
  return Number(headers.get("X-Total-Count") ?? 0);
}

export async function loadDashboard(): Promise<DashboardData> {
  const [home, notes, interviews, tutorSessions, labRuns, noteTotal, resourceTotal, runTotal, sessionTotal] = await Promise.all([
    learningApi.home(),
    notesApi.recent(),
    learningApi.recentSessions(),
    tutorApi.sessions(),
    codeLabApi.recentRuns(),
    total("/api/v1/notes?limit=1"),
    total("/api/v1/resources?limit=1"),
    total("/api/v1/code-lab/runs?limit=1"),
    total("/api/v1/tutor/sessions?limit=1"),
  ]);
  return {
    home,
    notes,
    interviews,
    tutorSessions: tutorSessions.slice(0, 4),
    labRuns,
    totals: {
      notes: noteTotal,
      resources: resourceTotal,
      labRuns: runTotal,
      tutorSessions: sessionTotal,
      evidence: home.concepts.reduce((sum, concept) => sum + concept.evidence.length, 0),
      demonstrated: home.concepts.filter((concept) => concept.state === "demonstrated").length,
      concepts: home.concepts.length,
    },
  };
}

export type ActivityItem = {
  key: string;
  kind: "Note" | "Tutor" | "Lab run" | "Interview" | "Evidence";
  title: string;
  detail: string;
  at: string;
  href: string;
};

const MODULE_NAMES: Record<string, string> = { "linked-list": "Linked List", stack: "Stack", queue: "Queue" };

/** One time-ordered feed of everything the learner has done, built only from stored records. */
export function activityFeed(data: DashboardData): ActivityItem[] {
  const items: ActivityItem[] = [
    ...data.notes.map((note) => ({
      key: `note-${note.id}`,
      kind: "Note" as const,
      title: note.title,
      detail: note.preview.slice(0, 90) || "No content yet",
      at: note.updated_at,
      href: "/notes",
    })),
    ...data.tutorSessions.map((session) => ({
      key: `tutor-${session.id}`,
      kind: "Tutor" as const,
      title: session.title,
      detail: `${session.message_count} messages`,
      at: session.updated_at,
      href: "/tutor",
    })),
    ...data.labRuns.map((run) => ({
      key: `run-${run.id}`,
      kind: "Lab run" as const,
      title: `${MODULE_NAMES[run.module_id] ?? run.module_id} · run #${run.id}`,
      detail: `${run.event_count} events${run.has_error ? " · ended with an error" : ""}`,
      at: run.created_at,
      href: `/code-lab?module=${run.module_id}`,
    })),
    ...data.interviews.map((session) => ({
      key: `interview-${session.id}`,
      kind: "Interview" as const,
      title: session.target_role,
      detail: session.status.replaceAll("_", " "),
      at: session.created_at,
      href: `/interview?session=${session.id}`,
    })),
    ...data.home.concepts.flatMap((concept) =>
      concept.evidence.map((item) => ({
        key: `evidence-${item.id}`,
        kind: "Evidence" as const,
        title: concept.title,
        detail: `${item.kind.replaceAll("_", " ")} · ${Math.round(item.score * 100)}%`,
        at: item.created_at,
        href: "/learning",
      })),
    ),
  ];
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 20);
}
