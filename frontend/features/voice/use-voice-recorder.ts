'use client';

import { type AudioType, VOICE_NOTE_MAX_SECONDS } from '@robis/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatTag, type Locale } from '../../lib/i18n/locales.ts';
import { canTypeOutSpeech, type Listening, listen } from './speech.ts';
import {
  atLimit,
  levelOf,
  pickRecordingType,
  RECORDING_BITS_PER_SECOND,
  uploadTypeOf,
  voiceSize,
} from './voice-note.ts';

/**
 * Recording a voice note in the browser: the microphone is asked for only
 * when the person presses record, a recording stops on its own at five
 * minutes, and the clock and level meter tick only while it records, so
 * nothing runs while the box sits idle.
 */

/** How often the clock and the level meter move while recording, in milliseconds. */
const TICK_MS = 100;

/** How often the recorder hands over what it has, so a long note is not held in one piece. */
const CHUNK_MS = 1000;

type VoicePhase = 'idle' | 'asking' | 'recording' | 'recorded';

/** What went wrong, said kindly in the panel. */
export type VoiceProblem = 'denied' | 'noMicrophone' | 'failed' | 'tooLarge' | 'empty';

/** How the words are coming along: typed out as heard, or not at all. */
type SpeechState = 'unsupported' | 'listening' | 'stopped' | 'failed';

export type VoiceDraft = { blob: Blob; type: AudioType; seconds: number };

export type VoiceRecorder = {
  /** Whether this browser can record at all (known once on the page). */
  supported: boolean;
  phase: VoicePhase;
  /** Asking for the microphone or recording: nothing is sent meanwhile. */
  busy: boolean;
  problem: VoiceProblem | null;
  elapsed: number;
  level: number;
  speech: SpeechState;
  /** The words heard so far, then the words to post, open to change. */
  words: string;
  setWords: (words: string) => void;
  draft: VoiceDraft | null;
  start: () => Promise<void>;
  stop: () => void;
  /** Throw the recording (and its words) away. */
  discard: () => void;
};

/** A live recording's parts, to stop and let go of together. */
type Session = {
  stream: MediaStream;
  recorder: MediaRecorder;
  context: AudioContext | null;
  timer: number;
  listening: Listening | null;
  keep: boolean;
};

function problemOf(error: unknown): VoiceProblem {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'noMicrophone';
  return 'failed';
}

/** A meter on the stream: an analyser to read levels from, or none where the browser cannot. */
function meterOn(stream: MediaStream): { context: AudioContext; read: () => number } | null {
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    return {
      context,
      read: () => {
        analyser.getByteTimeDomainData(samples);
        return levelOf(samples);
      },
    };
  } catch {
    return null;
  }
}

/**
 * The microphone and a recorder on it, or what went wrong. The browser
 * asks the person here, on the press of record, never before.
 */
async function openRecorder(
  mimeType: string,
): Promise<{ stream: MediaStream; recorder: MediaRecorder } | VoiceProblem> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
  } catch (error) {
    return problemOf(error);
  }
  try {
    const recorder = new MediaRecorder(stream, {
      mimeType,
      audioBitsPerSecond: RECORDING_BITS_PER_SECOND,
    });
    return { stream, recorder };
  } catch {
    for (const track of stream.getTracks()) track.stop();
    return 'failed';
  }
}

/** A finished recording as a note to send, or what is wrong with it. */
function noteFrom(chunks: Blob[], recorded: string, seconds: number): VoiceDraft | VoiceProblem {
  const type = uploadTypeOf(recorded);
  if (!type) return 'failed';
  const blob = new Blob(chunks, { type });
  const size = voiceSize(blob.size);
  if (size === 'ok') return { blob, type, seconds };
  return size === 'empty' ? 'empty' : 'tooLarge';
}

function release(session: Session) {
  window.clearInterval(session.timer);
  for (const track of session.stream.getTracks()) track.stop();
  void session.context?.close().catch(() => undefined);
}

/** The language speech is typed out in: the page's, in the browser's own regional form. */
export function speechLang(locale: Locale): string {
  return formatTag(locale, typeof navigator === 'undefined' ? [] : navigator.languages);
}

export function useVoiceRecorder(lang: string): VoiceRecorder {
  const [supported, setSupported] = useState(false);
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [problem, setProblem] = useState<VoiceProblem | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [speech, setSpeech] = useState<SpeechState>('unsupported');
  const [words, setWords] = useState('');
  const [draft, setDraft] = useState<VoiceDraft | null>(null);
  const session = useRef<Session | null>(null);

  // Known only in the browser, after the first paint, so the server's page matches.
  useEffect(() => {
    const can =
      typeof MediaRecorder !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function' &&
      pickRecordingType((type) => MediaRecorder.isTypeSupported(type)) !== null;
    setSupported(can);
    setSpeech(canTypeOutSpeech() ? 'stopped' : 'unsupported');
  }, []);

  // Leaving the page mid-recording lets go of the microphone and keeps nothing.
  useEffect(
    () => () => {
      const live = session.current;
      if (!live) return;
      live.keep = false;
      live.listening?.cancel();
      if (live.recorder.state !== 'inactive') live.recorder.stop();
      release(live);
    },
    [],
  );

  const stop = useCallback(() => {
    const live = session.current;
    if (!live || live.recorder.state === 'inactive') return;
    window.clearInterval(live.timer);
    setLevel(0);
    live.recorder.stop();
    live.listening?.finish((heard) => {
      setWords(heard);
      setSpeech((state) => (state === 'failed' ? state : 'stopped'));
    });
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    const mimeType = pickRecordingType((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) return;
    setProblem(null);
    setDraft(null);
    setWords('');
    setPhase('asking');

    const opened = await openRecorder(mimeType);
    if (typeof opened === 'string') {
      setProblem(opened);
      setPhase('idle');
      return;
    }
    const { stream, recorder } = opened;

    const chunks: Blob[] = [];
    const meter = meterOn(stream);
    const startedAt = performance.now();
    const secondsNow = () => (performance.now() - startedAt) / 1000;
    const live: Session = {
      stream,
      recorder,
      context: meter?.context ?? null,
      timer: 0,
      listening: null,
      keep: true,
    };
    session.current = live;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = () => {
      const seconds = Math.min(secondsNow(), VOICE_NOTE_MAX_SECONDS);
      release(live);
      session.current = null;
      if (!live.keep) return;
      const note = noteFrom(chunks, recorder.mimeType || mimeType, seconds);
      if (typeof note === 'string') {
        setProblem(note);
        setPhase('idle');
        return;
      }
      setDraft(note);
      setPhase('recorded');
    };

    live.timer = window.setInterval(() => {
      const now = secondsNow();
      setElapsed(now);
      if (meter) setLevel(meter.read());
      if (atLimit(now)) stop();
    }, TICK_MS);

    live.listening = listen(lang, setWords, () => setSpeech('failed'));
    if (live.listening) setSpeech('listening');
    else setSpeech(canTypeOutSpeech() ? 'failed' : 'unsupported');
    setElapsed(0);
    recorder.start(CHUNK_MS);
    setPhase('recording');
  }, [lang, stop]);

  const discard = useCallback(() => {
    const live = session.current;
    if (live) {
      live.keep = false;
      live.listening?.cancel();
      if (live.recorder.state !== 'inactive') live.recorder.stop();
      else release(live);
    }
    setDraft(null);
    setWords('');
    setElapsed(0);
    setLevel(0);
    setProblem(null);
    setPhase('idle');
    setSpeech((state) => (state === 'unsupported' ? state : 'stopped'));
  }, []);

  return {
    supported,
    phase,
    busy: phase === 'asking' || phase === 'recording',
    problem,
    elapsed,
    level,
    speech,
    words,
    setWords,
    draft,
    start,
    stop,
    discard,
  };
}
