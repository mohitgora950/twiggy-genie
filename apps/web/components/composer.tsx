'use client';

import { useState, type KeyboardEvent } from 'react';
import { addSpoken } from './speech';
import { VoiceButton } from './voice-button';

const MAX_LENGTH = 2000;

interface ComposerProps {
  busy: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function Composer({ busy, onSend, onStop }: ComposerProps) {
  const [text, setText] = useState('');

  function submit() {
    if (busy || text.trim() === '') return;
    onSend(text.trim());
    setText('');
  }
  function onKeyDown(event: KeyboardEvent) {
    // While an Indian-language keyboard composes a word, Enter belongs to the keyboard.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <form
      className="card mb-4 flex items-end gap-2 p-2 has-focus-visible:border-leaf"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <textarea
        aria-label="Message to Genie"
        className="field-sizing-content max-h-40 min-h-11 flex-1 resize-none px-3 py-2.5 outline-none"
        placeholder="Order, or ask Genie"
        rows={1}
        maxLength={MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {!busy && (
        <VoiceButton onText={(said) => setText((typed) => addSpoken(typed, said, MAX_LENGTH))} />
      )}
      {busy ? (
        <button type="button" className="button-quiet" onClick={onStop}>
          Stop
        </button>
      ) : (
        <button className="button-primary" disabled={text.trim() === ''}>
          Send
        </button>
      )}
    </form>
  );
}
