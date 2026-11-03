"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const navigation = [
  ["Dashboard", "/"],
  ["Tutor", "/tutor"],
  ["Resources", "/resources"],
  ["Interactive Labs", "/labs"],
  ["Linked List Lab", "/code-lab"],
  ["Quick Notes", "/notes"],
  ["My Learning", "/learning"],
  ["Brain Showcase", "/learn/brain"],
  ["Mock Interview", "/interview"],
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link href="/" className="brand"><span className="brand-mark">L</span><span>LearnEasy<small>LEARNING STUDIO</small></span></Link>
        <div className="nav-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navigation.map(([label, href], index) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined} className={`nav-link ${pathname === href ? "nav-active" : ""}`}>
              <span className="nav-index">0{index + 1}</span>{label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom"><span className="avatar">S</span><span>Student workspace<small>Demo mode</small></span></div>
      </aside>
      <main className="main-content">{children}</main>
    </div>
  );
}
