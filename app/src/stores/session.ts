import { create } from "zustand";

import type { SessionUser } from "@/lib/api";

export type SessionStatus = "unknown" | "authenticated" | "anonymous";

type SessionState = {
  user: SessionUser | null;
  status: SessionStatus;
  setSession: (user: SessionUser) => void;
  clearSession: () => void;
};

export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  status: "unknown",
  setSession: (user) => set({ user, status: "authenticated" }),
  clearSession: () => set({ user: null, status: "anonymous" }),
}));
