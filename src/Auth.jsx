import { useState } from 'react';
import { BookOpen } from 'lucide-react';
import { supabase } from './data';

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [reset, setReset] = useState(false);
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = reset
        ? await supabase.auth.resetPasswordForEmail(email.trim(), {
            redirectTo: `${window.location.origin}/reset-password`,
          })
        : await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
      if (result.error) throw result.error;
      if (reset)
        setMessage(
          'If this email has an account, a password reset link will arrive shortly.',
        );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <div className="login-shell">
        <div className="login-story">
          <div className="brand">
            <BookOpen />
            Content Studio
          </div>
          <span className="eyebrow">YOUR CONTENT. EVERYWHERE.</span>
          <h1>
            One place to create.
            <br />
            Every place to connect.
          </h1>
          <p>
            Give your team's ideas a home. Deliver articles, guides and stories
            to any website.
          </p>
        </div>
        <form className="card login-form" onSubmit={submit}>
          <h2>{reset ? 'Reset your password' : 'Welcome back'}</h2>
          <p className="muted">
            {reset
              ? 'We will email you a link to choose a new password.'
              : 'Sign in to your company workspace.'}
          </p>
          <label>
            Email
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {!reset && (
            <>
              <label>
                Password
                <input
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="text-button"
                aria-pressed={show}
                onClick={() => setShow(!show)}
              >
                {show ? 'Hide password' : 'Show password'}
              </button>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {message && <p role="status">{message}</p>}
          <button className="button primary" disabled={busy}>
            {busy ? 'Please wait…' : reset ? 'Send reset link' : 'Sign in'}
          </button>
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => {
              setReset(!reset);
              setError('');
              setMessage('');
              setPassword('');
            }}
          >
            {reset ? 'Back to sign in' : 'Forgot password?'}
          </button>
          <p className="muted small">
            Need workspace access? Contact your CMS administrator.
          </p>
        </form>
      </div>
      <footer className="login-footer">
        <strong>Developed by Ansh Yaduvanshi</strong>
      </footer>
    </div>
  );
}

export function ResetPassword({ onDone }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="boot">
      <form
        className="card padded settings-form"
        onSubmit={async (event) => {
          event.preventDefault();
          setError('');
          if (password !== confirm) {
            setError('Passwords do not match.');
            return;
          }
          setBusy(true);
          try {
            const { error } = await supabase.auth.updateUser({ password });
            if (error) throw error;
            onDone();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <h1>Choose a new password</h1>
        <label>
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <p className="muted small">Use at least 12 characters.</p>
        <label>
          Confirm password
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="button primary" disabled={busy}>
          {busy ? 'Updating…' : 'Update password'}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => onDone(false)}
        >
          Cancel
        </button>
      </form>
    </div>
  );
}
