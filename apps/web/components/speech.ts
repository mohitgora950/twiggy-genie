/** The parts of the browser's speech recognition that are used here. */
export interface Recognition {
  lang: string;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort: () => void;
}
type SpeechClass = new () => Recognition;

/** Chrome, Edge and Safari have it. Firefox does not. */
export function findSpeech(browser: object): SpeechClass | undefined {
  const { SpeechRecognition, webkitSpeechRecognition } = browser as Record<
    'SpeechRecognition' | 'webkitSpeechRecognition',
    SpeechClass | undefined
  >;
  return SpeechRecognition ?? webkitSpeechRecognition;
}

const NO_MICROPHONE = ['not-allowed', 'service-not-allowed', 'audio-capture'];

/** Listens to one sentence. Returns a function that stops listening and drops the sentence. */
export function listen(
  Speech: SpeechClass,
  onText: (text: string) => void,
  onEnd: (microphone: 'ok' | 'blocked') => void,
): () => void {
  const recognition = new Speech();
  let microphone: 'ok' | 'blocked' = 'ok';
  // Indian English also writes down Hindi words in Latin letters, as people type them.
  recognition.lang = 'en-IN';
  recognition.onresult = ({ results }) => {
    const text = results[0]?.[0]?.transcript.trim();
    if (text) onText(text);
  };
  recognition.onerror = ({ error }) => {
    if (NO_MICROPHONE.includes(error)) microphone = 'blocked';
  };
  // The browser calls this last, also after an error or when nobody spoke.
  recognition.onend = () => onEnd(microphone);
  recognition.start();
  return () => {
    recognition.onresult = null;
    recognition.onend = null;
    recognition.abort();
  };
}

/** Adds spoken words behind typed ones, and stays inside the limit of the message box. */
export function addSpoken(typed: string, spoken: string, maxLength: number): string {
  return `${typed.trimEnd()} ${spoken}`.trim().slice(0, maxLength);
}
