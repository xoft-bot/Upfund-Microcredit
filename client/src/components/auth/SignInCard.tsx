import { FormEvent, useState } from 'react';
import { signInWithPassword } from '../../services/firebase.js';

export function SignInCard() {
  const [showLaunch] = useState(() => {
    try {
      if (sessionStorage.getItem('upfund-entry-launched')) return false;
      sessionStorage.setItem('upfund-entry-launched', '1');
      return true;
    } catch { return false; }
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signInWithPassword(email, password);
      setPassword('');
    } catch (signInError) {
      const code = signInError instanceof Error ? signInError.message : 'AUTHENTICATION_FAILED';
      setError(code.includes('invalid-credential') || code.includes('wrong-password') ? 'The email or password is incorrect.' : code === 'FIREBASE_CLIENT_NOT_CONFIGURED' ? 'Sign-in is not configured in this environment.' : 'Sign-in failed. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  return <section className="card auth-card" aria-labelledby="sign-in-title">
    {showLaunch && <div className="entry-launch" aria-hidden="true"><img src="/upfund-mark.svg" alt="" /><span>Small Loans. Big Dreams</span></div>}
    <img className="entry-card-logo" src="/upfund-logo.svg" alt="Upfund — Small Loans. Big Dreams" />
    <h2 id="sign-in-title">Sign in to Upfund</h2>
    {error && <p className="form-error" role="alert">{error}</p>}
    <form className="portal-form" onSubmit={submit} noValidate>
      <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required disabled={busy} /></label>
      <label>Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required disabled={busy} /></label>
      <button className="primary-button full-button" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="note entry-help">Use the account Upfund gave you. An administrator can help if you cannot sign in.</p>
  </section>;
}
