// Sign-in for the real workspace: Upfund's existing accounts, by email or with Google. There is no sign-up here, as in the original.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { signInProblem, type Identity } from "@/lib/api/upfund/identity";
import { GoogleLogo } from "./google-logo";
import { Field } from "./inputs";
import { SignInFrame } from "./signin-frame";

export function OriginalSignIn({ identity, google, demoUrl, notice }: { identity: Identity; google: boolean; demoUrl: string | null; notice: string | null }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [busy, setBusy] = useState<"email" | "google" | null>(null), [problem, setProblem] = useState<string | null>(null);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  async function run(kind: "email" | "google", work: () => Promise<void>) {
    setBusy(kind); setProblem(null);
    try { await work(); if (open.current) setPassword(""); } catch (error) { if (open.current) setProblem(signInProblem(error)); } finally { if (open.current) setBusy(null); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run("email", () => identity.email(email, password)); };
  return (
    <SignInFrame kicker="Real workspace" title="Staff access" text="Manage clients, applications, loans, collections and reports with your assigned Upfund permissions."
      access="For approved Upfund staff. Access is managed by your administrator." demo={demoUrl && <a href={demoUrl}>Demo</a>}>
          <div className="staff-signin-heading">
            <span className="eyebrow">Welcome back</span>
            <h1 className="display-title">Sign in to Upfund</h1>
            <p>Use your staff Google account, or the email and password already registered with Upfund.</p>
          </div>
          {notice && !problem && <div className="state-panel" role="status">{notice}</div>}
          {google && <><div className="auth-social"><button type="button" className="auth-google" disabled={busy !== null} onClick={() => void run("google", identity.google)}>{busy === "google" ? <Loader2 size={18} className="spin" /> : <GoogleLogo />} Sign in with Google</button></div><div className="auth-divider"><span>or use your staff email</span></div></>}
          <form className="modal-form" onSubmit={submit}>
            <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy !== null} /></Field>
            <Field label="Password"><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy !== null} /></Field>
            {problem && <div className="error-banner" role="alert">{problem}</div>}
            <button type="submit" className="button button-primary" disabled={busy !== null}>{busy === "email" && <Loader2 className="spin" size={15} />} {busy === "email" ? "Signing in…" : "Sign in"}</button>
          </form>
          <p className="staff-signin-help">Need access or help with your password? Contact your Upfund administrator.</p>
    </SignInFrame>
  );
}
