"use client";

import { ArrowRight, Check, Eye, EyeOff, LoaderCircle, LockKeyhole, Mail } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import { Logo } from "@/components/brand/logo";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { hydrateSession } from "@/lib/session";
import { useSessionStore } from "@/stores/session";

const MIN_PASSWORD = 10;
const LOOP = ["Learn", "Visualize", "Interact", "Experiment", "Understand", "Assess", "Improve"];

/** Only same-site relative paths are honoured, so `?next=` cannot redirect off the site. */
export function safeNextPath(search: string): string {
  const next = new URLSearchParams(search).get("next");
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") && !next.startsWith("/register") && next !== "/"
    ? next
    : "/dashboard";
}

const COPY = {
  login: {
    title: "Welcome back",
    lead: "Sign in to pick up where your last session left off.",
    submit: "Sign in",
    switchText: "New to LearnEasy?",
    switchLink: "Create an account",
    switchHref: "/register",
    showcase: "Ask about your own lectures. Every claim cites its source.",
    picture: { src: "/landing/tutor.jpg", width: 750, height: 794, alt: "The tutor answering from a lecture transcript with a cited source" },
  },
  register: {
    title: "Create your studio",
    lead: "Free, private to you, and ready in a few seconds.",
    submit: "Create account",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/login",
    showcase: "Run the idea step by step, then predict what happens next.",
    picture: { src: "/landing/lab.jpg", width: 1016, height: 965, alt: "The Code Lab part-way through a stack program" },
  },
} as const;

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const setSession = useSessionStore((state) => state.setSession);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const copy = COPY[mode];
  const longEnough = password.length >= MIN_PASSWORD;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = new FormData(event.currentTarget);
    try {
      const result =
        mode === "login"
          ? await api.login(String(form.get("email")), String(form.get("password")))
          : await api.register(String(form.get("email")), String(form.get("password")));
      setSession(result.user);
      void hydrateSession(true).catch(() => undefined);
      router.push(safeNextPath(window.location.search));
    } catch (submitError) {
      setError(errorMessage(submitError, "Unable to authenticate"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-split">
      <section className="auth-side">
        <header className="auth-top">
          <Link href="/" className="auth-logo" aria-label="LearnEasy home">
            <Logo size={34} />
          </Link>
          <Link href="/" className="auth-home">
            Back to home
          </Link>
        </header>

        <div className="auth-card">
          <h1>{copy.title}</h1>
          <p className="auth-lead">{copy.lead}</p>
          <form onSubmit={submit} className="auth-form">
            <label className="auth-field">
              <span>Email address</span>
              <span className="auth-input">
                <Mail size={17} aria-hidden="true" />
                <input name="email" type="email" autoComplete="email" placeholder="you@university.edu" required />
              </span>
            </label>
            <div className="auth-field">
              <label htmlFor="auth-password">Password</label>
              <span className="auth-input">
                <LockKeyhole size={17} aria-hidden="true" />
                <input
                  id="auth-password"
                  name="password"
                  type={visible ? "text" : "password"}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  minLength={mode === "register" ? MIN_PASSWORD : 1}
                  maxLength={128}
                  placeholder={mode === "register" ? `At least ${MIN_PASSWORD} characters` : "Your password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-describedby={mode === "register" ? "password-rule" : undefined}
                  required
                />
                <button
                  type="button"
                  className="auth-reveal"
                  onClick={() => setVisible((shown) => !shown)}
                  aria-label={visible ? "Hide password" : "Show password"}
                >
                  {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </button>
              </span>
            </div>
            {mode === "register" && (
              <p id="password-rule" className={`auth-rule ${longEnough ? "auth-rule-met" : ""}`}>
                <Check size={14} aria-hidden="true" />
                {MIN_PASSWORD} or more characters
                <span className="visually-hidden">{longEnough ? " (met)" : " (not yet met)"}</span>
              </p>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button className="primary-button auth-submit" disabled={busy}>
              {busy ? (
                <>
                  <LoaderCircle size={17} className="auth-spin" aria-hidden="true" />
                  Please wait…
                </>
              ) : (
                <>
                  {copy.submit}
                  <ArrowRight size={17} aria-hidden="true" />
                </>
              )}
            </button>
          </form>
          <p className="auth-switch">
            {copy.switchText} <Link href={copy.switchHref}>{copy.switchLink}</Link>
          </p>
        </div>

        <p className="auth-fineprint">Your notes, resources and progress are private to your account.</p>
      </section>

      <aside className="auth-showcase" aria-label="Inside LearnEasy">
        <div className="auth-showcase-copy">
          <p className="auth-showcase-title">Learn by doing.</p>
          <p>{copy.showcase}</p>
          <ol className="auth-loop" aria-label="The learning loop">
            {LOOP.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
        <figure className="auth-picture">
          <Image
            src={copy.picture.src}
            width={copy.picture.width}
            height={copy.picture.height}
            alt={copy.picture.alt}
            sizes="(max-width: 1000px) 0px, 560px"
            priority
          />
        </figure>
      </aside>
    </div>
  );
}
