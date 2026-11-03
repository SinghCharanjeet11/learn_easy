"use client";

import Link from "next/link";
import { useEffect } from "react";

import { hydrateSession } from "@/lib/session";
import { useSessionStore } from "@/stores/session";

/** The page's one action: create a studio, or go straight back to it when already signed in. */
export function LandingAction({ className = "lp-button" }: { className?: string }) {
  const status = useSessionStore((state) => state.status);
  useEffect(() => {
    void hydrateSession().catch(() => undefined);
  }, []);
  return status === "authenticated" ? (
    <Link className={className} href="/dashboard">
      Open your studio
    </Link>
  ) : (
    <Link className={className} href="/register">
      Create your studio
    </Link>
  );
}
