'use client';

import { Logo } from '@/components/logo';

/** Shown when a page cannot load, most often because the API is not reachable. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="mx-auto max-w-md px-5 py-6">
      <Logo />
      <h1 className="mt-10 text-3xl font-bold tracking-tight">The kitchen is not answering</h1>
      <p className="mt-2 mb-6 text-quiet">
        We could not reach Twiggy. It may be waking up, which takes up to a minute.
      </p>
      <button type="button" className="button-primary" onClick={reset}>
        Try again
      </button>
    </main>
  );
}
