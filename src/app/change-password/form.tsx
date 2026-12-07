"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import LanguageSwitcher from "@/components/language-switcher";
import { localizeNode, type Language } from "@/lib/i18n";

export default function ChangePasswordForm({
  displayName,
  email,
  preferredLanguage,
}: {
  displayName: string;
  email: string;
  preferredLanguage: Language;
}) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [language, setLanguage] = useState<Language>(preferredLanguage || "en");

  async function changeLanguage(nextLanguage: Language) {
    if (nextLanguage === language) return;
    try {
      const response = await fetch("/api/account/language", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: nextLanguage }),
      });
      if (!response.ok) throw new Error("Language preference could not be saved.");
      setLanguage(nextLanguage);
    } catch {
      setError("Language preference could not be saved.");
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (next.length < 12 || next.length > 128) {
      setError("Use a password between 12 and 128 characters.");
      return;
    }
    if (next !== confirm) {
      setError("The new passwords do not match.");
      return;
    }
    if (next === current) {
      setError("Choose a new password, not the temporary password.");
      return;
    }

    setBusy(true);
    try {
      const result = await authClient.changePassword({
        currentPassword: current,
        newPassword: next,
        revokeOtherSessions: true,
      });
      if (result.error) {
        throw new Error(result.error.message || "Could not update the password.");
      }
      const complete = await fetch("/api/account/password/complete", { method: "POST" });
      if (!complete.ok) {
        throw new Error("Password updated, but account setup could not be completed. Sign in again.");
      }
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the password.");
    } finally {
      setBusy(false);
    }
  }

  return localizeNode((
    <main className="login-shell" lang={language}>
      <section className="login-panel">
        <div className="login-language"><LanguageSwitcher language={language} onChange={(next) => void changeLanguage(next)} /></div>
        <div className="brand-mark">B</div>
        <p className="eyebrow">ACCOUNT SECURITY</p>
        <h1>Set your<br /><span>new password.</span></h1>
        <p className="login-copy">
          Welcome, {displayName}. Replace the temporary password before using the portal.
        </p>
        <form className="stack-form" onSubmit={submit}>
          <label>Account</label>
          <input value={email} readOnly />
          <label>Temporary password</label>
          <input type="password" autoComplete="current-password" value={current}
            onChange={(event) => setCurrent(event.target.value)} required />
          <label>New password (12 characters minimum)</label>
          <input type="password" autoComplete="new-password" minLength={12} value={next}
            onChange={(event) => setNext(event.target.value)} required />
          <label>Confirm new password</label>
          <input type="password" autoComplete="new-password" minLength={12} value={confirm}
            onChange={(event) => setConfirm(event.target.value)} required />
          <button className="primary-btn" disabled={busy}>
            {busy ? "Updating…" : "Save and continue"}
          </button>
        </form>
        {error && <p className="notice error-notice" role="alert">{error}</p>}
        <div className="login-foot">
          <span>Use a unique password and do not share it.</span>
          <span>Your other signed-in sessions will be revoked.</span>
        </div>
      </section>
      <aside className="login-aside">
        <div className="aside-kicker">BODELI DIVISION</div>
        <div className="aside-copy">
          <p>Secure access.<br />Clear responsibility.<br /><strong>Reliable records.</strong></p>
          <span>RDSS project monitoring and TS register</span>
        </div>
        <div className="aside-bottom"><span>ACCOUNT SETUP</span><span>01 / 01</span></div>
      </aside>
    </main>
  ), language);
}
