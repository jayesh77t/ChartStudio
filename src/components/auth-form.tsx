"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardEvent, FormEvent, KeyboardEvent, Suspense, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, LoaderCircle, Mail } from "lucide-react";
import { authClient } from "@/lib/auth-client";

function AuthFormInner({ verify = false }: { verify?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [otpBoxes, setOtpBoxes] = useState<string[]>(Array(6).fill(""));
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const otp = otpBoxes.join("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [google, setGoogle] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [secretReady, setSecretReady] = useState(false);
  const [emailReady, setEmailReady] = useState(false);
  const [statusReady, setStatusReady] = useState(false);
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    const queryEmail = params.get("email") || sessionStorage.getItem("chart-studio-email") || "";
    setEmail(queryEmail);
    fetch("/api/auth/status", { cache: "no-store" }).then((response) => response.json()).then((status) => { setDatabaseReady(Boolean(status.databaseConfigured)); setSecretReady(Boolean(status.secretConfigured)); setGoogle(Boolean(status.googleConfigured)); setEmailReady(Boolean(status.emailConfigured)); }).catch(() => undefined).finally(() => setStatusReady(true));
  }, [params]);
  useEffect(() => {
    if (!countdown) return;
    const timer = window.setTimeout(() => setCountdown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  async function submitEmail(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: "sign-in" });
      if (result.error) throw new Error(result.error.message || "We could not send a code.");
      sessionStorage.setItem("chart-studio-email", email.trim());
      router.push(`/verify-email?email=${encodeURIComponent(email.trim())}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We could not send a verification code. Check your email setup.");
    } finally { setBusy(false); }
  }

  async function submitOtp(event: FormEvent) {
    event.preventDefault(); if (!email) { setError("Enter your email address first."); return; }
    if (!/^\d{6}$/.test(otp)) { setError("Enter the six-digit code from your email."); return; }
    setError(""); setBusy(true);
    try {
      const result = await authClient.signIn.emailOtp({ email, otp, callbackURL: "/app" });
      if (result.error) throw new Error(result.error.message || "That code did not work. Request a new one and try again.");
      sessionStorage.removeItem("chart-studio-email");
      router.push("/app");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We could not verify that code."); }
    finally { setBusy(false); }
  }

  async function signInGoogle() {
    setError(""); setBusy(true);
    try {
      const result = await authClient.signIn.social({ provider: "google", callbackURL: "/app" });
      if (result.error) throw new Error(result.error.message || "Google sign-in is unavailable.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Google sign-in is not configured."); setBusy(false); }
  }

  function focusOtp(index: number) {
    otpRefs.current[Math.max(0, Math.min(5, index))]?.focus();
  }

  function fillOtp(start: number, digits: string) {
    const nextBoxes = [...otpBoxes];
    for (let offset = 0; offset < digits.length && start + offset < 6; offset++) nextBoxes[start + offset] = digits[offset];
    setOtpBoxes(nextBoxes);
    focusOtp(start + digits.length);
  }

  function handleOtpChange(index: number, raw: string) {
    const digits = raw.replace(/\D/g, "");
    if (!digits) { const nextBoxes = [...otpBoxes]; nextBoxes[index] = ""; setOtpBoxes(nextBoxes); return; }
    if (digits.length > 1) { fillOtp(index, digits.slice(0, 6 - index)); return; }
    const nextBoxes = [...otpBoxes]; nextBoxes[index] = digits; setOtpBoxes(nextBoxes);
    if (index < 5) focusOtp(index + 1);
  }

  function handleOtpKeyDown(index: number, event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Backspace") {
      event.preventDefault();
      const nextBoxes = [...otpBoxes];
      if (nextBoxes[index]) { nextBoxes[index] = ""; setOtpBoxes(nextBoxes); }
      else if (index > 0) { nextBoxes[index - 1] = ""; setOtpBoxes(nextBoxes); focusOtp(index - 1); }
    } else if (event.key === "ArrowLeft") { event.preventDefault(); focusOtp(index - 1); }
    else if (event.key === "ArrowRight") { event.preventDefault(); focusOtp(index + 1); }
  }

  function handleOtpPaste(index: number, event: ClipboardEvent<HTMLInputElement>) {
    event.preventDefault();
    const digits = event.clipboardData.getData("text").replace(/\D/g, "");
    if (!digits) return;
    if (digits.length >= 6) {
      setOtpBoxes(digits.slice(0, 6).split(""));
      focusOtp(5);
    } else fillOtp(index, digits);
  }

  async function resendCode() {
    if (countdown) return;
    setBusy(true); setError("");
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (result.error) throw new Error(result.error.message || "We could not resend the code.");
      setCountdown(30);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "We could not resend a code."); }
    finally { setBusy(false); }
  }

  return <div className="auth-page">
    <aside className="auth-side"><Link className="brand-lockup" href="/"><span className="brand-mark"><ChartNoAxesCombined size={17} /></span><span>chart<span className="brand-accent">studio</span></span></Link><div className="auth-copy"><h1>Your data has a story.<br />Let&apos;s find it.</h1><p>Build charts that make sense, create dashboards that keep your team aligned, and turn the next question into a clear next step.</p><div style={{ display: "flex", gap: 7, marginTop: 19 }}><span className="demo-badge" style={{ borderColor: "#ffffff50", color: "white", background: "#ffffff19" }}>✦ No subscriptions</span><span className="demo-badge" style={{ borderColor: "#ffffff50", color: "white", background: "#ffffff19" }}>◈ Built for clarity</span></div></div><div className="auth-side-foot">© 2026 Chart Studio · Analytics for everyone</div></aside>
    <section className="auth-form-side"><div className="auth-form">
      {verify ? <><Link href="/login" style={{ display: "inline-flex", alignItems: "center", gap: 6, marginBottom: 24, color: "#858d9c", fontSize: 10 }}><ArrowLeft size={13} /> Back to sign in</Link><h2>Check your inbox</h2><p>Enter the six-digit code we sent to <strong style={{ color: "#555d70" }}>{email || "your email"}</strong>. It expires in five minutes.</p><form onSubmit={submitOtp}><label className="field-label">Verification code<div className="auth-code">{otpBoxes.map((digit, index) => <input key={index} ref={(element) => { otpRefs.current[index] = element; }} autoFocus={index === 0} inputMode="numeric" autoComplete={index === 0 ? "one-time-code" : "off"} maxLength={1} value={digit} onChange={(event) => handleOtpChange(index, event.target.value)} onKeyDown={(event) => handleOtpKeyDown(index, event)} onPaste={(event) => handleOtpPaste(index, event)} onFocus={(event) => event.target.select()} aria-label={`Verification code digit ${index + 1}`} />)}</div></label>{error && <p role="alert" style={{ color: "#be5057", fontSize: 10 }}>{error}</p>}<button className="action-primary" disabled={busy} style={{ width: "100%", height: 42 }}>{busy ? <LoaderCircle size={15} className="spin" /> : null} Continue to workspace <ArrowRight size={14} /></button></form><p className="auth-footnote">Didn&apos;t receive it? <button onClick={() => void resendCode()} disabled={busy || countdown > 0} style={{ border: 0, padding: 0, color: "#6658d8", background: "none", fontWeight: 650, cursor: countdown ? "default" : "pointer" }}>{countdown ? `Resend in ${countdown}s` : "Send a new code"}</button></p></> : <><h2>Welcome to Chart Studio</h2><p>Sign in or create a free account to save your projects across devices.</p><form onSubmit={submitEmail}><label className="field-label">Email address<input className="field-control" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" /></label>{error && <p role="alert" style={{ color: "#be5057", fontSize: 10 }}>{error}</p>}<button className="action-primary" disabled={busy || !emailReady} style={{ width: "100%", height: 42 }}>{busy ? <LoaderCircle size={15} className="spin" /> : <Mail size={14} />} {emailReady ? "Continue with email" : "Email sign-in unavailable"}</button></form>{!emailReady && <p style={{ margin: "8px 0 0", color: "#b37e44", fontSize: 9, lineHeight: 1.5 }}>{!databaseReady ? "MongoDB Atlas must be configured to enable account sign-in." : !secretReady ? "Set BETTER_AUTH_SECRET on the server to enable account sign-in." : "Email OTP needs Resend and a verified sender configured."} You can still upload files and build dashboards.</p>}{google && <><div className="auth-divider">or</div><button className="google-button" onClick={() => void signInGoogle()} disabled={busy}><span style={{ fontWeight: 750, color: "#4285f4", fontSize: 15 }}>G</span> Continue with Google</button></>}{statusReady && !google && <p style={{ margin: "8px 0 0", color: "#b37e44", fontSize: 9, lineHeight: 1.5 }}>Google sign-in needs MongoDB, BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.</p>}<p className="auth-footnote">By continuing, you agree to our <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.</p></>}
    </div></section>
  </div>;
}

export function AuthForm({ verify = false }: { verify?: boolean }) {
  return <Suspense fallback={<div className="auth-page"><div /> <div className="auth-form-side">Loading sign in…</div></div>}><AuthFormInner verify={verify} /></Suspense>;
}

