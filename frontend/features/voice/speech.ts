/**
 * Words from speech, where the browser can type them out (the Web Speech
 * API). Chrome and Edge send the sound to their maker's servers to do it,
 * Safari may do it on the device or online; the composer says the browser
 * may process speech online. Nothing here is sent to Robis until the person
 * posts the words themselves.
 */

/** The little of the Web Speech API used here; TypeScript's DOM types leave it out. */
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type RecognitionEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type RecognitionConstructor = new () => Recognition;

/** The browser's speech recogniser, by either of its names, or null if it has none. */
function recognitionConstructor(): RecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export function canTypeOutSpeech(): boolean {
  return recognitionConstructor() !== null;
}

/** Errors that mean "nothing was said", not that it failed. */
const QUIET_ERRORS = new Set(['no-speech', 'aborted']);

/** How long to wait for the last words after stopping, in milliseconds. */
const LAST_WORDS_MS = 1500;

export type Listening = {
  /** Stop listening; `done` gets everything heard once the last words are in. */
  finish: (done: (words: string) => void) => void;
  /** Stop and throw away what was heard. */
  cancel: () => void;
};

/**
 * Listen until told to stop, passing on the words as they come (`heard`)
 * and saying when it could not (`failed`). The browser ends a long session
 * of its own accord now and then; it is started again until stopped.
 */
export function listen(
  lang: string,
  heard: (words: string) => void,
  failed: () => void,
): Listening | null {
  const Ctor = recognitionConstructor();
  if (!Ctor) return null;
  let recognition: Recognition;
  try {
    recognition = new Ctor();
  } catch {
    return null;
  }
  let settled = '';
  let pending = '';
  let active = true;
  let onFinished: (() => void) | null = null;

  recognition.lang = lang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.onresult = (event) => {
    pending = '';
    for (let index = event.resultIndex; index < event.results.length; index++) {
      const result = event.results[index]!;
      const words = result[0].transcript;
      if (result.isFinal) settled = joinWords(settled, words);
      else pending = joinWords(pending, words);
    }
    heard(joinWords(settled, pending));
  };
  recognition.onerror = (event) => {
    if (QUIET_ERRORS.has(event.error)) return;
    active = false;
    failed();
  };
  recognition.onend = () => {
    if (active) {
      try {
        recognition.start();
        return;
      } catch {
        active = false;
      }
    }
    onFinished?.();
  };
  try {
    recognition.start();
  } catch {
    return null;
  }

  return {
    finish(done) {
      let given = false;
      const give = () => {
        if (given) return;
        given = true;
        done(joinWords(settled, pending));
      };
      onFinished = give;
      // Some browsers never say they have ended: the words go anyway.
      window.setTimeout(give, LAST_WORDS_MS);
      active = false;
      try {
        recognition.stop();
      } catch {
        give();
      }
    },
    cancel() {
      active = false;
      onFinished = null;
      try {
        recognition.abort();
      } catch {
        // Already stopped.
      }
    },
  };
}

function joinWords(before: string, more: string): string {
  const a = before.trim();
  const b = more.trim();
  if (!a) return b;
  return b ? `${a} ${b}` : a;
}
