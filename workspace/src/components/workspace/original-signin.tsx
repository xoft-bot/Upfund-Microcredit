// Sign-in for the real workspace: Upfund's existing accounts, by email or with Google. There is no sign-up here, as in the original.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { signInProblem, type Identity } from "@/lib/api/upfund/identity";
import { Field } from "./inputs";

export function GoogleLogo() {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" /><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" /><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" /><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" /></svg>;
}
export function OriginalSignIn({ identity, google, notice }: { identity: Identity; google: boolean; notice: string | null }) {
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [busy, setBusy] = useState<"email" | "google" | null>(null), [problem, setProblem] = useState<string | null>(null);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  async function run(kind: "email" | "google", work: () => Promise<void>) {
    setBusy(kind); setProblem(null);
    try { await work(); if (open.current) setPassword(""); } catch (error) { if (open.current) setProblem(signInProblem(error)); } finally { if (open.current) setBusy(null); }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void run("email", () => identity.email(email, password)); };
  return (
    <div className="auth-screen"><div className="auth-card animate-rise">
      <BrandLogo className="auth-logo" />
      <h1 className="display-title">Sign in to Upfund</h1>
      {notice && !problem && <div className="state-panel" role="status">{notice}</div>}
      {google && <><div className="auth-social"><button type="button" className="auth-google" disabled={busy !== null} onClick={() => void run("google", identity.google)}>{busy === "google" ? <Loader2 size={18} className="spin" /> : <GoogleLogo />} Sign in with Google</button></div><div className="auth-divider"><span>or with email</span></div></>}
      <form className="modal-form" onSubmit={submit}>
        <Field label="Email"><input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required disabled={busy !== null} /></Field>
        <Field label="Password"><input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required disabled={busy !== null} /></Field>
        {problem && <div className="error-banner" role="alert">{problem}</div>}
        <button type="submit" className="button button-primary" disabled={busy !== null}>{busy === "email" && <Loader2 className="spin" size={15} />} {busy === "email" ? "Signing in…" : "Sign in"}</button>
      </form>
      <p>Use the account Upfund gave you. An administrator can help if you cannot sign in.</p>
    </div></div>
  );
}
