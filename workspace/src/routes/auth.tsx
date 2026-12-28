import { createFileRoute, Link, redirect, useHydrated, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { SignInFrame } from "@/components/workspace/signin-frame";
import { GoogleLogo } from "@/components/workspace/google-logo";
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
    <SignInFrame kicker="Demo workspace" title="Try it with your team" text="Explore clients, applications, loans, collections and reports in a workspace kept apart from Upfund’s own records."
      access="Upfund staff sign in to real records at Upfund’s own address." demo={hydrated && trialAllowed() && <Link to="/trial">Demo</Link>}>
        <div className="staff-signin-heading">
        <h1 className="display-title">{mode === "signin" ? "Welcome back." : "Join your branch."}</h1>
        <p>{mode === "signin" ? "This is the demo workspace. It is separate from Upfund’s own records and accounts." : "New team members get access once an admin approves them."}</p>
        </div>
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
    </SignInFrame>
  );
}
