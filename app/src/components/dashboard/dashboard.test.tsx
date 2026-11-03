import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Dashboard } from "./dashboard";
import type { DashboardData } from "./dashboard-data";
import { useSessionStore } from "@/stores/session";

vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("./dashboard-data", async (importOriginal) => ({ ...(await importOriginal<typeof import("./dashboard-data")>()), loadDashboard: vi.fn() }));

import { loadDashboard } from "./dashboard-data";

const concept = { id: "ll-node-pointer", title: "Nodes and pointers", description: "A node stores a value.", prerequisites: [], domain: "dsa" };

function data(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    home: { concepts: [{ ...concept, state: "not_assessed", explanation: "No evidence yet.", evidence: [] }], recommendations: [], mode: "demo" },
    notes: [],
    interviews: [],
    tutorSessions: [],
    labRuns: [],
    totals: { notes: 0, resources: 0, labRuns: 0, tutorSessions: 0, evidence: 0, demonstrated: 0, concepts: 1 },
    ...overrides,
  };
}

describe("dashboard", () => {
  beforeEach(() => {
    useSessionStore.getState().setSession({ id: 5, email: "learner@example.com", mode: "demo" });
  });

  it("shows real totals without a mode badge and the first empty loop stage as the next step", async () => {
    vi.mocked(loadDashboard).mockResolvedValue(data());
    render(<Dashboard />);
    expect(await screen.findByRole("heading", { level: 1, name: /learner’s studio/ })).toBeInTheDocument();
    expect(screen.getByText("0 / 1")).toBeInTheDocument();
    expect(screen.queryByText("Demo")).toBeNull();
    expect(screen.getByRole("link", { name: /Resources.*Add your first resource/ })).toHaveAttribute("href", "/resources");
    expect(screen.getByText(/No lab runs yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask the tutor" })).toHaveAttribute("href", "/tutor");
  });

  it("lists stored activity, newest first, on the activity tab", async () => {
    vi.mocked(loadDashboard).mockResolvedValue(
      data({
        labRuns: [{ id: 3, module_id: "stack", event_count: 8, has_error: false, created_at: "2026-11-03T10:00:00Z" }],
        tutorSessions: [
          { id: 2, title: "Hash tables", context: { kind: "none" }, message_count: 4, created_at: "2026-11-03T09:00:00Z", updated_at: "2026-11-03T11:00:00Z" },
        ],
        totals: { notes: 0, resources: 1, labRuns: 1, tutorSessions: 1, evidence: 0, demonstrated: 0, concepts: 1 },
      }),
    );
    render(<Dashboard />);
    fireEvent.click(await screen.findByRole("tab", { name: "Activity" }));
    const titles = screen.getAllByText(/Hash tables|Stack · run #3/).map((element) => element.textContent);
    expect(titles).toEqual(["Hash tables", "Stack · run #3"]);
  });
});
