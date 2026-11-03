"use client";

import { BookOpenText, Boxes, Brain, FileText, FlaskConical, GraduationCap, LayoutDashboard, LibraryBig, MessagesSquare, Mic, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { unsyncedDraftCount } from "@/features/notes/drafts";
import { UNAUTHORIZED_EVENT, errorMessage } from "@/lib/http";
import { hydrateSession, signOut } from "@/lib/session";
import { useSessionStore } from "@/stores/session";
import { LoadingState } from "@/components/ui/states";
import { Logo } from "@/components/brand/logo";
import { AccountMenu } from "@/components/layout/account-menu";
import { ThemeToggle } from "@/components/theme/theme-toggle";

const navigation: ReadonlyArray<readonly [string, string, LucideIcon]> = [
  ["Dashboard", "/dashboard", LayoutDashboard],
  ["Tutor", "/tutor", MessagesSquare],
  ["Resources", "/resources", LibraryBig],
  ["Interactive Labs", "/labs", Boxes],
  ["Code Lab", "/code-lab", FlaskConical],
  ["Quick Notes", "/notes", FileText],
  ["My Learning", "/learning", GraduationCap],
  ["Brain Showcase", "/learn/brain", Brain],
  ["Mock Interview", "/interview", Mic],
  ["Settings", "/settings", Settings],
];

function currentPath(): string {
  return typeof window === "undefined" ? "/" : `${window.location.pathname}${window.location.search}`;
}

export function AppShell({ children, requireAuth = true }: { children: ReactNode; requireAuth?: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useSessionStore((state) => state.user);
  const status = useSessionStore((state) => state.status);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");

  useEffect(() => {
    void hydrateSession().catch(() => undefined);
    function onUnauthorized() {
      useSessionStore.getState().clearSession();
    }
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  useEffect(() => {
    if (requireAuth && status === "anonymous") router.replace(`/login?next=${encodeURIComponent(currentPath())}`);
  }, [requireAuth, router, status]);

  async function handleSignOut() {
    if (!user) return;
    const unsynced = (() => {
      try {
        return unsyncedDraftCount(user.id);
      } catch {
        return 0;
      }
    })();
    if (
      unsynced &&
      !window.confirm(
        `${unsynced} note draft${unsynced === 1 ? " has" : "s have"} not synced yet. Signing out removes ${unsynced === 1 ? "it" : "them"} from this device. Sign out anyway?`,
      )
    )
      return;
    setSigningOut(true);
    setSignOutError("");
    try {
      await signOut();
      router.push("/login");
    } catch (reason) {
      setSignOutError(errorMessage(reason, "Could not sign out"));
    } finally {
      setSigningOut(false);
    }
  }

  const blocked = requireAuth && status !== "authenticated";
  const section = navigation.find(([, href]) => pathname === href || pathname.startsWith(`${href}/`))?.[0] ?? "Studio";
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/dashboard" className="brand" aria-label="LearnEasy dashboard">
          <Logo size={32} />
        </Link>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map(([label, href, Icon]) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link key={href} href={href} aria-current={active ? "page" : undefined} className={`nav-link ${active ? "nav-active" : ""}`}>
                <Icon className="nav-icon" size={16} aria-hidden="true" />
                {label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <span className="topbar-title">{section}</span>
          <div className="topbar-actions">
            <ThemeToggle />
            {user ? (
              <AccountMenu email={user.email} onSignOut={() => void handleSignOut()} signingOut={signingOut} />
            ) : (
              <Link href="/login" className="topbar-signin">
                <BookOpenText size={16} aria-hidden="true" />
                Sign in
              </Link>
            )}
          </div>
        </header>
        {signOutError && (
          <p role="alert" className="form-error topbar-error">
            {signOutError}
          </p>
        )}
        <main className="main-content">
          {blocked ? <LoadingState label={status === "anonymous" ? "Redirecting to sign in" : "Checking your session"} /> : children}
        </main>
      </div>
    </div>
  );
}
