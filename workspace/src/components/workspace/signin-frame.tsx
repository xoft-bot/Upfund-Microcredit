// The sign-in page's frame: who it is for on the left, the form on the right, and the Demo button in the top corner.
import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand/logo";

export function SignInFrame({ kicker, title, text, access, demo, children }: { kicker: string; title: string; text: string; access: string; demo: ReactNode; children: ReactNode }) {
  return (
    <div className="auth-screen staff-signin">
      <section className="staff-signin-brand" aria-label="About this workspace">
        <BrandLogo tone="dark" className="staff-signin-logo" />
        <div className="staff-signin-intro"><span className="staff-signin-kicker">{kicker}</span><h2>{title}</h2><p>{text}</p></div>
        <p className="staff-signin-access">{access}</p>
      </section>
      <main className="staff-signin-main">
        {demo && <div className="staff-signin-demo">{demo}</div>}
        <div className="staff-signin-form animate-rise">{children}</div>
      </main>
    </div>
  );
}
