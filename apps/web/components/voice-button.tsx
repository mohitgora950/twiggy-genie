'use client';

import { useEffect, useRef, useState } from 'react';
import { findSpeech, listen } from './speech';

const LABELS = { ready: 'Speak', listening: 'Listening…', blocked: 'No microphone' };

/** Writes what the user says into the message box. The user still presses Send. */
export function VoiceButton({ onText }: { onText: (text: string) => void }) {
  // Hidden until the browser says that it can listen.
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<keyof typeof LABELS>('ready');
  const stop = useRef<() => void>();
  useEffect(() => {
    setSupported(findSpeech(window) !== undefined);
    return () => stop.current?.();
  }, []);
  if (!supported) return null;

  function start() {
    const Speech = findSpeech(window);
    if (!Speech) return;
    setState('listening');
    stop.current = listen(Speech, onText, (microphone) => {
      stop.current = undefined;
      setState(microphone === 'ok' ? 'ready' : 'blocked');
    });
  }
  return (
    <button
      type="button"
      className="button-quiet grid size-11 shrink-0 place-items-center p-0 sm:block sm:size-auto sm:px-4 sm:py-2.5"
      title="Speak your message. You can change it before you send it."
      disabled={state === 'listening'}
      onClick={start}
    >
      {/* Phones have room for the picture only. Screen readers get the words everywhere. */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
        className={`size-5 sm:hidden ${state === 'listening' ? 'text-leaf motion-safe:animate-pulse' : ''} ${state === 'blocked' ? 'text-chilli' : ''}`}
      >
        <rect x="9" y="3" width="6" height="11" rx="3" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        {state === 'blocked' && <path d="M4 4l16 16" />}
      </svg>
      <span className="sr-only sm:not-sr-only">{LABELS[state]}</span>
    </button>
  );
}
