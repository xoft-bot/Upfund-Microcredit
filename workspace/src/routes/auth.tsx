import { createFileRoute, Link, redirect, useHydrated, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { BrandLogo } from "@/components/brand/logo";
import { chooseAdapter, demoSignIn, trialAllowed } from "@/lib/api/mode";

export const Route = createFileRoute("/auth")({
  beforeLoad: () => { if (!demoSignIn) throw redirect({ to: "/trial" }); },
  head: () => ({
    meta: [
      { title: "Sign in — Upfund" },
      { name: "description", content: "Sign in to the Upfund microcredit workspace." },
      { property: "og:title", content: "Sign in — Upfund" },
      { property: "og:description", content: "Sign in to the Upfund microcredit workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function GoogleLogo() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
  );
}

function AuthPage() {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage("");
    chooseAdapter("cloud"); // signing in always means the real records
    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      setBusy(false);
      if (error) return setMessage(error.message);
      navigate({ to: "/overview" });
    } else {
      const { data, error } = await supabase.auth.signUp({
        email, password, options: { emailRedirectTo: window.location.origin, data: { full_name: name } },
      });
      setBusy(false);
      if (error) return setMessage(error.message);
      if (data.session) navigate({ to: "/overview" });
      else setMessage("Check your email to confirm your account, then sign in.");
    }
  }

  async function social(provider: "google" | "lovable") {
    chooseAdapter("cloud");
    const result = await lovable.auth.signInWithOAuth(provider, { redirect_uri: window.location.origin });
    if (result.error) return setMessage(result.error.message);
    if (result.redirected) return;
    navigate({ to: "/overview" });
  }

  return (
    <div className="auth-screen">
      <div className="auth-card animate-rise">
        <BrandLogo className="auth-logo" />
        <h1 className="display-title">{mode === "signin" ? "Welcome back." : "Join your branch."}</h1>
        <p>{mode === "signin" ? "This is the demo workspace. It is separate from Upfund’s own records and accounts." : "New team members get access once an admin approves them."}</p>
        <div className="auth-social">
          <button type="button" className="auth-google" onClick={() => social("google")}><GoogleLogo /> Continue with Google</button>
          <button type="button" className="button button-outline" onClick={() => social("lovable")}><LovableMark className="size-[18px]" /> Continue with Lovable</button>
        </div>
        <div className="auth-divider"><span>or with email</span></div>
        <form className="modal-form" onSubmit={submit}>
          {mode === "signup" && <label>Full name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>}
          <label>Email<input type="email" autoComplete="email" placeholder="name@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
          <label>Password<input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          {message && <div className="state-panel" role="status">{message}</div>}
          <button type="submit" className="button button-primary" disabled={busy}>{busy && <Loader2 className="spin" size={15} />} {mode === "signin" ? "Sign in" : "Create account"}</button>
        </form>
        <button className="text-link auth-switch" onClick={() => { setMode(mode === "signin" ? "signup" : "signin"); setMessage(""); }}>
          {mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}
        </button>
        {hydrated && trialAllowed() && <Link to="/trial" className="text-link auth-switch">Try it without an account</Link>}
      </div>
    </div>
  );
}
