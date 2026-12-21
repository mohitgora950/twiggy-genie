'use client';

import { useState, type FormEvent } from 'react';
import { send } from '@/lib/client';

export function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { email, password } = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      await send('POST', '/api/auth/login', { email, password });
      window.location.assign('/chat');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <label className="block font-semibold">
        Email
        <input
          name="email"
          type="email"
          autoComplete="email"
          className="field mt-1.5 font-normal"
          required
        />
      </label>
      <label className="block font-semibold">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          className="field mt-1.5 font-normal"
          required
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-chilli-soft px-4 py-3 text-chilli">
          {error}
        </p>
      )}
      <button className="button-primary" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
    </form>
  );
}
