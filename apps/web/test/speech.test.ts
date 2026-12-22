import { describe, expect, it, vi } from 'vitest';
import { addSpoken, findSpeech, listen, type Recognition } from '../components/speech';

/** A browser's speech recognition that the test drives by hand. */
function fakeSpeech() {
  const made: FakeRecognition[] = [];
  class FakeRecognition implements Recognition {
    lang = '';
    onresult: Recognition['onresult'] = null;
    onerror: Recognition['onerror'] = null;
    onend: Recognition['onend'] = null;
    start = vi.fn();
    abort = vi.fn(() => this.onend?.());
    constructor() {
      made.push(this);
    }
    hear = (transcript: string) => this.onresult?.({ results: [[{ transcript }]] });
  }
  const onText = vi.fn();
  const onEnd = vi.fn();
  const stop = listen(FakeRecognition, onText, onEnd);
  const [recognition] = made;
  if (!recognition) throw new Error('Nothing listens');
  return { Speech: FakeRecognition, recognition, onText, onEnd, stop };
}

describe('listen', () => {
  it('passes one sentence on, then ends', () => {
    const { recognition, onText, onEnd } = fakeSpeech();
    expect(recognition.lang).toBe('en-IN');
    expect(recognition.start).toHaveBeenCalledOnce();
    recognition.hear(' masala dosa please ');
    recognition.onend?.();
    expect(onText.mock.calls).toEqual([['masala dosa please']]);
    expect(onEnd).toHaveBeenCalledWith('ok');
  });

  it.each([
    ['not-allowed', 'blocked'],
    ['audio-capture', 'blocked'],
    ['no-speech', 'ok'],
    ['network', 'ok'],
  ])('ends after the error "%s" with a microphone that is %s', (error, microphone) => {
    const { recognition, onText, onEnd } = fakeSpeech();
    recognition.onerror?.({ error });
    recognition.onend?.();
    expect(onText).not.toHaveBeenCalled();
    expect(onEnd).toHaveBeenCalledWith(microphone);
  });

  it('writes nothing for silence, or after it was stopped', () => {
    const { recognition, onText, onEnd, stop } = fakeSpeech();
    recognition.hear('  ');
    stop();
    recognition.hear('too late');
    expect(recognition.abort).toHaveBeenCalledOnce();
    expect(onText).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });
});

it('finds speech recognition only in browsers that have it', () => {
  const { Speech } = fakeSpeech();
  expect(findSpeech({ SpeechRecognition: Speech })).toBe(Speech);
  expect(findSpeech({ webkitSpeechRecognition: Speech })).toBe(Speech);
  expect(findSpeech({})).toBeUndefined();
});

it('adds spoken words behind typed ones', () => {
  expect(addSpoken('', 'masala dosa', 50)).toBe('masala dosa');
  expect(addSpoken('two ', 'masala dosas', 50)).toBe('two masala dosas');
  expect(addSpoken('x'.repeat(48), 'dosa', 50)).toHaveLength(50);
});
