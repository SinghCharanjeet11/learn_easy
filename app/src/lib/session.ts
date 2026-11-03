import { purgeDrafts } from "@/features/notes/drafts";
import { useSessionStore } from "@/stores/session";

import { api } from "./api";
import { ApiError } from "./http";

let hydration: Promise<void> | null = null;

/** Load the current account once per page load; 401 resolves to an anonymous session. */
export function hydrateSession(force = false): Promise<void> {
  if (hydration && !force) return hydration;
  hydration = api
    .me()
    .then((user) => useSessionStore.getState().setSession(user))
    .catch((reason: unknown) => {
      if (reason instanceof ApiError && reason.status === 401) useSessionStore.getState().clearSession();
      else throw reason;
    })
    .finally(() => {
      if (useSessionStore.getState().status === "unknown") hydration = null;
    });
  return hydration;
}

/** End the session on the server and remove this account's local drafts from the device. */
export async function signOut(everywhere = false): Promise<void> {
  const user = useSessionStore.getState().user;
  try {
    await (everywhere ? api.logoutAll() : api.logout());
  } finally {
    if (user) {
      try {
        purgeDrafts(user.id);
      } catch {
        // Storage can be unavailable (private mode); the session is still ended.
      }
    }
    useSessionStore.getState().clearSession();
    hydration = null;
  }
}

export function resetHydrationForTests(): void {
  hydration = null;
}
