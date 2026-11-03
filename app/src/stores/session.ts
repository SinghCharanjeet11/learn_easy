import { create } from "zustand";

import type { SessionUser } from "@/lib/api";

type SessionState = {
  user: SessionUser | null;
  csrfToken: string | null;
  setSession: (user: SessionUser, csrfToken: string) => void;
  clearSession: () => void;
};

export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  csrfToken: null,
  setSession: (user, csrfToken) => set({ user, csrfToken }),
  clearSession: () => set({ user: null, csrfToken: null }),
}));
