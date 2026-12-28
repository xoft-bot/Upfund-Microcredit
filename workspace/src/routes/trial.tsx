import { createFileRoute, Link, useHydrated, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BrandLogo } from "@/components/brand/logo";
import { chooseAdapter, demoSignIn, session, trialAllowed } from "@/lib/api/mode";
import { initials } from "@/components/workspace/ui";

const description = "Explore the Upfund workspace with invented records.";
export const Route = createFileRoute("/trial")({
  head: () => ({
    meta: [
      { title: "Demo workspace — Upfund" }, { name: "description", content: description }, { name: "robots", content: "noindex, nofollow" },
      { property: "og:title", content: "Demo workspace — Upfund" }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TrialPage,
});

/** On Upfund's own address the demo sits beside the staff sign-in. */
const staffSignIn = import.meta.env["VITE_UPFUND_SIGN_IN_PATH"] as string | undefined;
const people = [
  { id: "st-admin", name: "Miriam Atwine", role: "Administrator · all branches" },
  { id: "st-manager", name: "Paul Wasswa", role: "Branch manager · Kampala Central" },
  { id: "st-officer", name: "Daniel Ochieng", role: "Loan officer · Kampala Central" },
  { id: "st-collector", name: "Brian Kizito", role: "Collector · Kampala Central" },
  { id: "st-accountant", name: "Peter Ssali", role: "Accountant · all branches" },
];
function TrialPage() {
  const hydrated = useHydrated(), navigate = useNavigate(), queryClient = useQueryClient();
  const [opening, setOpening] = useState<string | null>(null);
  async function enter(id: string) {
    setOpening(id);
    const { trial } = await import("@/lib/api/trial/adapter");
    chooseAdapter("trial"); session.set(false); trial().actAs(id); queryClient.clear();
    await navigate({ to: "/overview" });
  }
  return (
    <div className="auth-screen"><div className="auth-card">
      <BrandLogo className="auth-logo" />
      <h1 className="display-title">Demo workspace</h1>
      {hydrated && !trialAllowed() ? <><p>The demo is switched off here.</p>{demoSignIn && <Link to="/auth" className="button button-primary">Go to sign in</Link>}</> : <>
        <p>Every person and amount is invented. No account is needed and no Upfund record can be seen or changed.</p>
        <ul className="simple-list person-list">{people.map((p) => <li key={p.id}><button type="button" className="row" disabled={!hydrated || opening !== null} onClick={() => void enter(p.id)} data-testid={`enter-${p.id}`}><span className="avatar">{initials(p.name)}</span><span><strong>{p.name}</strong><small>{p.role}</small></span><b>{opening === p.id ? "Opening…" : "Open"}</b></button></li>)}</ul>
        {demoSignIn && <Link to="/auth" className="text-link auth-switch">Sign in with a demo account</Link>}{staffSignIn && <a href={staffSignIn} className="text-link auth-switch">Back to staff sign-in</a>}</>}
    </div></div>
  );
}
