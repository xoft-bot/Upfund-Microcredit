// Upfund's own sign-in: the original's Firebase project, its existing people and their existing passwords. It creates no account here,
// gives nobody a role (the original's /api/v1/session does that) and is never used by the demo workspace.
import { setSignedInConnection, type FirebaseWebConfig } from "./config";

export interface SignedInUser { uid: string; email: string | null; name: string | null }
/** The few things needed from Firebase, so the rules below can be tested without it. */
export interface IdentityProvider {
  /** Reports the signed-in person now and on every later change. Refreshing a token may report the same person again. */
  watch: (listener: (user: SignedInUser | null) => void) => () => void;
  token: (force: boolean) => Promise<string | null>;
  email: (email: string, password: string) => Promise<void>;
  google: () => Promise<void>;
  signOut: () => Promise<void>;
}
export type IdentityState =
  | { status: "loading" }
  | { status: "signed-out"; notice: string | null }
  | { status: "signed-in"; user: SignedInUser; epoch: number };

const messages: Record<string, string> = {
  "auth/invalid-credential": "The email or password is incorrect.", "auth/wrong-password": "The email or password is incorrect.", "auth/user-not-found": "The email or password is incorrect.",
  "auth/invalid-email": "Enter an email address such as name@example.com.",
  "auth/user-disabled": "This account has been switched off. Ask an Upfund administrator.",
  "auth/too-many-requests": "Too many attempts. Wait a few minutes, then try again.",
  "auth/network-request-failed": "The connection was lost. Check it and try again.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site, then try again.",
  "auth/account-exists-with-different-credential": "This email already signs in with a password. Use email and password below.",
  "auth/operation-not-allowed": "This way of signing in is not switched on for Upfund.",
  "auth/unauthorized-domain": "Google sign-in has not been allowed from this address yet. Use email and password below.",
};
/** What to tell someone when signing in fails. Closing the Google window is a choice, not a mistake, so it says nothing. */
export function signInProblem(error: unknown): string | null {
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") return null;
  return messages[code] ?? "Sign-in failed. Check your connection and try again.";
}

/**
 * Keeps one person's work apart from the next. When the person changes (sign-out, another tab, another account) everything still
 * loading is aborted and `clear` empties what was read, before anyone hears about the new person.
 */
export function createIdentity(provider: IdentityProvider, apiOrigin: string, clear: () => void) {
  let state: IdentityState = { status: "loading" }, epoch = 0, work = new AbortController(), notice: string | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: IdentityState) => { state = next; listeners.forEach((l) => l()); };
  function leave() { work.abort(new DOMException("The signed-in person changed", "AbortError")); setSignedInConnection(null); clear(); }

  const stop = provider.watch((user) => {
    if (user && state.status === "signed-in" && state.user.uid === user.uid) return; // only a fresh token for the same person
    if (state.status === "signed-in") leave();
    if (!user) { publish({ status: "signed-out", notice }); notice = null; return; }
    const mine = ++epoch;
    work = new AbortController();
    const { signal } = work;
    setSignedInConnection({
      baseUrl: `${apiOrigin}/`, trustedOrigin: apiOrigin,
      // A token is only handed to the person it belongs to: a request begun by the previous person gets none.
      getToken: async (force = false) => { const token = signal.aborted ? null : await provider.token(force); return signal.aborted || mine !== epoch ? null : token; },
      signal: () => signal,
      expired: () => { if (mine === epoch && !signal.aborted) void end("Your session ended. Sign in again."); },
    });
    publish({ status: "signed-in", user, epoch: mine });
  });
  async function end(why: string | null) {
    notice = why;
    if (state.status === "signed-in") { leave(); publish({ status: "signed-out", notice: why }); }
    await provider.signOut();
  }
  return {
    state: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    email: provider.email, google: provider.google, signOut: () => end(null), stop,
  };
}
export type Identity = ReturnType<typeof createIdentity>;

/** Loaded only by an original-host build, so no other visitor downloads Firebase. The default app is used on purpose: at the same
 * address it shares the original app's existing session, so staff who are already signed in stay signed in. */
export async function firebaseProvider(config: FirebaseWebConfig, emulator: string | null): Promise<IdentityProvider> {
  const [{ getApp, getApps, initializeApp }, sdk] = await Promise.all([import("firebase/app"), import("firebase/auth")]);
  const auth = sdk.getAuth(getApps().length ? getApp() : initializeApp(config));
  if (emulator) sdk.connectAuthEmulator(auth, emulator, { disableWarnings: true });
  return {
    watch: (listener) => sdk.onIdTokenChanged(auth, (user) => listener(user ? { uid: user.uid, email: user.email, name: user.displayName } : null)),
    token: async (force) => (auth.currentUser ? auth.currentUser.getIdToken(force) : null),
    email: async (email, password) => { await sdk.signInWithEmailAndPassword(auth, email.trim(), password); },
    google: async () => { const google = new sdk.GoogleAuthProvider(); google.setCustomParameters({ prompt: "select_account" }); await sdk.signInWithPopup(auth, google); },
    signOut: () => sdk.signOut(auth),
  };
}
