import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Dashboard } from "./dashboard";
import { useSessionStore } from "@/stores/session";

vi.mock("@/components/layout/app-shell", () => ({ AppShell: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("@/lib/api", () => ({ api: { me: vi.fn(), logout: vi.fn() } }));
vi.mock("@/features/learning/api", () => ({ learningApi: { home: vi.fn(), recentSessions: vi.fn() } }));
vi.mock("@/features/notes/api", () => ({ notesApi: { list: vi.fn(), recent: vi.fn() } }));

import { api } from "@/lib/api";
import { learningApi } from "@/features/learning/api";
import { notesApi } from "@/features/notes/api";

describe("dashboard", () => {
  beforeEach(() => {
    useSessionStore.getState().clearSession();
    vi.mocked(api.me).mockResolvedValue({ id: 5, email: "learner@example.com", mode: "demo" });
    vi.mocked(learningApi.home).mockResolvedValue({ concepts: [], recommendations: [], mode: "demo" });
    vi.mocked(learningApi.recentSessions).mockResolvedValue([]);
    vi.mocked(notesApi.recent).mockResolvedValue([]);
  });

  it("shows real-data empty states and links to learning actions", async () => {
    render(<Dashboard />);

    expect(await screen.findByRole("heading", { name: "Welcome back, learner" })).toBeInTheDocument();
    expect(screen.getByText("Your notebook is ready")).toBeInTheDocument();
    expect(screen.getByText("No interview sessions yet")).toBeInTheDocument();
    expect(screen.getByText("No revision recommendation")).toBeInTheDocument();
    expect(screen.getByText("Lab runs are not stored as recent activity yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ask the tutor" })).toHaveAttribute("href", "/tutor");
    expect(screen.getByRole("link", { name: "Open Quick Notes" })).toHaveAttribute("href", "/notes");
    await waitFor(() => expect(learningApi.recentSessions).toHaveBeenCalledOnce());
  });
});
