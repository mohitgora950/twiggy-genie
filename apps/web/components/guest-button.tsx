'use client';

import { useState } from 'react';
import { send } from '@/lib/client';

export function GuestButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start() {
    setBusy(true);
    setError('');
    try {
      await send('POST', '/api/auth/guest');
      window.location.assign('/chat');
    } catch (cause) {
      setError((cause as Error).message);
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="button-primary" onClick={start} disabled={busy}>
        {busy ? 'Setting the table…' : 'Try it without an account'}
      </button>
      {error && (
        <p role="alert" className="mt-3 text-chilli">
          {error}
        </p>
      )}
    </div>
  );
}
