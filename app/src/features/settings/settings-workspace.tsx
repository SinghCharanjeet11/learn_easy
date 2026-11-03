"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FormEvent } from "react";

import { AppShell } from "@/components/layout/app-shell";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/http";
import { signOut } from "@/lib/session";
import { purgeDrafts } from "@/features/notes/drafts";
import { useSessionStore } from "@/stores/session";

export function SettingsWorkspace() {
  const router = useRouter();
  const user = useSessionStore((state) => state.user);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = String(form.get("new_password"));
    if (next !== String(form.get("confirm_password"))) {
      setError("The new passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await api.changePassword(String(form.get("current_password")), next);
      event.currentTarget.reset();
      setMessage("Password changed. Every other signed-in device has been signed out.");
    } catch (reason) {
      setError(errorMessage(reason, "Could not change the password"));
    } finally {
      setBusy(false);
    }
  }

  async function signOutEverywhere() {
    setBusy(true);
    setError("");
    try {
      await signOut(true);
      router.push("/login");
    } catch (reason) {
      setError(errorMessage(reason, "Could not sign out everywhere"));
      setBusy(false);
    }
  }

  async function deleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !window.confirm("Delete your account and every note, resource, session and piece of evidence? This cannot be undone.")) return;
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api.deleteAccount(String(form.get("password")));
      try {
        purgeDrafts(user.id);
      } catch {
        /* storage unavailable */
      }
      useSessionStore.getState().clearSession();
      router.push("/register");
    } catch (reason) {
      setError(errorMessage(reason, "Could not delete the account"));
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <header className="page-header">
        <span className="eyebrow">ACCOUNT</span>
        <h1>Settings</h1>
        <p>Signed in as {user?.email}.</p>
      </header>
      <div className="settings-layout">
        {message && (
          <p className="assessment-feedback" role="status">
            {message}
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <section className="panel">
          <h2>Change password</h2>
          <form className="settings-form" onSubmit={changePassword}>
            <label>
              Current password
              <input name="current_password" type="password" autoComplete="current-password" required maxLength={128} />
            </label>
            <label>
              New password
              <input name="new_password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} />
            </label>
            <label>
              Confirm new password
              <input name="confirm_password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} />
            </label>
            <button className="primary-button" disabled={busy}>
              Change password
            </button>
          </form>
        </section>
        <section className="panel">
          <h2>AI providers</h2>
          <p className="settings-status">
            <span className={`settings-dot ${user?.mode === "live" ? "is-on" : ""}`} aria-hidden="true" />
            {user?.mode === "live"
              ? "Connected. Questions and retrieved excerpts are sent to the configured provider."
              : "Not connected. Answers are extracted from your own resources and always cite them."}
          </p>
        </section>
        <section className="panel">
          <h2>Sessions</h2>
          <p>Sign out on every device where this account is signed in, including this one.</p>
          <button className="quiet-button" disabled={busy} onClick={() => void signOutEverywhere()}>
            Sign out everywhere
          </button>
        </section>
        <section className="panel danger-zone">
          <h2>Delete account</h2>
          <p>Permanently removes your account and all of its data.</p>
          <form className="settings-form" onSubmit={deleteAccount}>
            <label>
              Password
              <input name="password" type="password" autoComplete="current-password" required maxLength={128} />
            </label>
            <button className="quiet-button danger-button" disabled={busy}>
              Delete my account
            </button>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
