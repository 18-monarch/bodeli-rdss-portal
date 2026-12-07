"use client";

import { useState } from "react";

const ADMIN_EMAIL = "de2bdldiv.mgvcl@gebmail.com";

export default function SetupAdminPage() {
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 14) {
      setError("Use at least 14 characters for the administrator password.");
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/bootstrap/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token, newPassword: password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Setup could not be completed.");
      setDone(true);
      setToken("");
      setPassword("");
      setConfirm("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="brand-mark">B</div>
        <p className="eyebrow">ONE-TIME ADMINISTRATOR SETUP</p>
        <h1>Secure your<br /><span>Division Admin account.</span></h1>
        {done ? (
          <>
            <p className="notice success-notice">Administrator account is ready. Sign in using your email and the password you just created.</p>
            <a className="primary-btn" href="/login">Continue to sign in</a>
          </>
        ) : (
          <>
            <p className="login-copy">This one-time setup is available only before the Division Admin account has a password.</p>
            <form className="stack-form" onSubmit={submit}>
              <label htmlFor="admin-email">Division Admin email</label>
              <input id="admin-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
              <label htmlFor="setup-token">One-time setup token</label>
              <input id="setup-token" type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} required />
              <label htmlFor="admin-password">Choose password (14 characters minimum)</label>
              <input id="admin-password" type="password" autoComplete="new-password" minLength={14} value={password} onChange={(event) => setPassword(event.target.value)} required />
              <label htmlFor="admin-confirm">Confirm password</label>
              <input id="admin-confirm" type="password" autoComplete="new-password" minLength={14} value={confirm} onChange={(event) => setConfirm(event.target.value)} required />
              <button className="primary-btn" disabled={busy}>{busy ? "Setting up account…" : "Create Division Admin password"}</button>
            </form>
            {error && <p className="notice error-notice" role="alert">{error}</p>}
            <div className="login-foot"><span>Never share your setup token or password.</span></div>
          </>
        )}
      </section>
      <aside className="login-aside">
        <div className="aside-kicker">BODELI DIVISION</div>
        <div className="aside-copy">
          <p>One secure<br />division workspace.<br /><strong>Account control.</strong></p>
          <span>RDSS project monitoring and TS register</span>
        </div>
        <div className="aside-bottom"><span>INITIAL SETUP</span><span>01 / 01</span></div>
      </aside>
    </main>
  );
}
