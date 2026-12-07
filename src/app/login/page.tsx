"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import LanguageSwitcher from "@/components/language-switcher";
import { localizeNode, type Language } from "@/lib/i18n";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [language, setLanguage] = useState<Language>("en");
  const [languageTouched, setLanguageTouched] = useState(false);

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await authClient.signIn.email({
        email: email.trim().toLowerCase(), password, rememberMe: true,
      });
      if (result.error) throw new Error(result.error.message || "Email or password is incorrect.");
      const response = await fetch("/api/session", { cache: "no-store" });
      const session = await response.json();
      if (!response.ok || !session.authenticated) {
        await authClient.signOut();
        throw new Error("This account has no active portal access. Contact the Division Admin.");
      }
      if (languageTouched) {
        const languageResponse = await fetch("/api/account/language", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language }),
        });
        if (!languageResponse.ok) throw new Error("Language preference could not be saved.");
      }
      window.location.assign(session.user.mustChangePassword ? "/change-password" : "/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return localizeNode((
    <main className="login-shell" lang={language}>
      <section className="login-panel">
        <div className="login-language"><LanguageSwitcher language={language} onChange={(next) => { setLanguage(next); setLanguageTouched(true); }} /></div>
        <div className="brand-mark">B</div>
        <p className="eyebrow">BODELI DIVISION · RDSS</p>
        <h1>Welcome to the<br /><span>RDSS Portal.</span></h1>
        <p className="login-copy">One secure workspace for TS registration, division progress and cumulative reports.</p>
        <form className="stack-form" onSubmit={signIn}>
          <label htmlFor="email">Registered email address</label>
          <input id="email" type="email" autoComplete="username" value={email}
            onChange={(event) => setEmail(event.target.value)} placeholder="name@gebmail.com" required />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="current-password" value={password}
            onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required />
          <button className="primary-btn" disabled={busy}>{busy ? "Signing in…" : "Sign in securely"}</button>
        </form>
        {error && <p className="notice error-notice" role="alert">{error}</p>}
        <div className="login-foot">
          <span>Only accounts approved by the Division Admin can sign in.</span>
          <span>Forgot your password? Contact the Division Admin for a reset.</span>
        </div>
        <p className="login-foot"><a href="/setup-admin">First-time Division Admin setup</a></p>
      </section>
      <aside className="login-aside">
        <div className="aside-kicker">BODELI DIVISION</div>
        <div className="aside-copy">
          <p>Clear records.<br />Reliable progress.<br /><strong>One division view.</strong></p>
          <span>RDSS project monitoring and TS register</span>
        </div>
        <div className="aside-bottom"><span>RDSS MANAGEMENT WORKSPACE</span><span>01 / 01</span></div>
      </aside>
    </main>
  ), language);
}
