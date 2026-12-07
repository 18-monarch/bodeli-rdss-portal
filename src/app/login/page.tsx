"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "otp">("email");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function sendOtp(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    const normalized = email.trim().toLowerCase();
    if (!normalized.endsWith("@gebmail.com")) {
      setError("Use your approved MGVCL office email address ending in @gebmail.com.");
      setBusy(false); return;
    }
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: normalized, type: "sign-in" });
      if (result.error) throw new Error(result.error.message || "OTP could not be sent.");
      setEmail(normalized);
      setStep("otp");
      setMessage("A one-time code has been sent to your office email.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP delivery is not available.");
    } finally { setBusy(false); }
  }

  async function verifyOtp(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp: otp.trim() });
      if (result.error) throw new Error(result.error.message || "The code could not be verified.");
      window.location.assign("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The verification code is invalid or expired.");
    } finally { setBusy(false); }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <div className="brand-mark">B</div>
        <p className="eyebrow">BODELI DIVISION · RDSS</p>
        <h1>Welcome to the<br /><span>RDSS Portal.</span></h1>
        <p className="login-copy">One secure workspace for TS registration, division progress and cumulative reports.</p>
        {step === "email" ? (
          <form className="stack-form" onSubmit={sendOtp}>
            <label>Official MGVCL email</label>
            <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gebmail.com" required />
            <button className="primary-btn" disabled={busy}>{busy ? "Sending code…" : "Continue with office email"}</button>
          </form>
        ) : (
          <form className="stack-form" onSubmit={verifyOtp}>
            <label>Verification code</label>
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" required />
            <button className="primary-btn" disabled={busy || otp.length < 6}>{busy ? "Verifying…" : "Verify and sign in"}</button>
            <button type="button" className="text-btn" onClick={() => { setStep("email"); setOtp(""); setMessage(""); setError(""); }}>Use a different email</button>
          </form>
        )}
        {message && <p className="notice success-notice">{message}</p>}
        {error && <p className="notice error-notice">{error}</p>}
        <div className="login-foot">
          <span>Access is limited to pre-approved MGVCL office email accounts.</span>
          <span>Need access? Contact your Division Admin.</span>
        </div>
      </section>
      <aside className="login-aside">
        <div className="aside-kicker">BODELI DIVISION</div>
        <div className="aside-copy">
          <p>Clear records.<br />Reliable progress.<br /><strong>One division view.</strong></p>
          <span>RDSS project monitoring and TS register</span>
        </div>
        <div className="aside-bottom"><span>MGVCL · INTERNAL WORKSPACE</span><span>01 / 01</span></div>
      </aside>
    </main>
  );
}
