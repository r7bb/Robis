import {
  AUDIO_TYPES,
  type AudioType,
  baseMediaType,
  COMMENT_MAX_LENGTH,
  VOICE_NOTE_MAX_BYTES,
  VOICE_NOTE_MAX_SECONDS,
} from '@robis/shared';

/**
 * The decisions behind a voice note, kept apart from the browser so they
 * can be tested: which format to record in, how long and how large one may
 * be, how its time reads, and what its file is called.
 */

/**
 * The formats to record in, best first: Opus in WebM where the browser can
 * (Chrome, Firefox, Edge), MP4 where it cannot (Safari), Ogg as a last try.
 */
const RECORDING_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
] as const;

/** Speech is clear at this rate, and five minutes stays near 2 MB. */
export const RECORDING_BITS_PER_SECOND = 48_000;

/** The speeds a voice note plays at, in turn. */
const PLAYBACK_RATES = [1, 1.5, 2] as const;

/** The first format this browser can record in, or null if none. */
export function pickRecordingType(isSupported: (type: string) => boolean): string | null {
  for (const type of RECORDING_TYPES) {
    try {
      if (isSupported(type)) return type;
    } catch {
      // A browser that throws on a type it does not know simply cannot record it.
    }
  }
  return null;
}

/** The type a recording is sent under, without its codec, or null if it is not one taken. */
export function uploadTypeOf(recorded: string): AudioType | null {
  const base = baseMediaType(recorded);
  return (AUDIO_TYPES as readonly string[]).includes(base) ? (base as AudioType) : null;
}

/** Seconds as the clock on a player reads them: `0:07`, `1:05`, `12:30`. */
export function formatDuration(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, '0')}`;
}

/** Seconds left before a recording stops on its own, never below zero. */
export function secondsLeft(elapsed: number): number {
  return Math.max(0, Math.ceil(VOICE_NOTE_MAX_SECONDS - elapsed));
}

/** Whether a recording has reached the longest a voice note may be. */
export function atLimit(elapsed: number): boolean {
  return elapsed >= VOICE_NOTE_MAX_SECONDS;
}

export type VoiceSize = 'ok' | 'empty' | 'tooLarge';

/** Whether a recording can be sent as it is. */
export function voiceSize(bytes: number): VoiceSize {
  if (bytes <= 0) return 'empty';
  return bytes > VOICE_NOTE_MAX_BYTES ? 'tooLarge' : 'ok';
}

const EXTENSIONS: Record<AudioType, string> = {
  'audio/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
};

/**
 * The file a voice note is kept as, its length in the name: a recording
 * from the browser often says nothing of how long it is until it has played
 * through, and the name lets the player show it straight away.
 */
export function voiceNoteName(seconds: number, type: AudioType): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : 0;
  return `voice-note-${whole}s.${EXTENSIONS[type]}`;
}

/** A voice note's length from its name (see `voiceNoteName`), or null if the name does not say. */
export function secondsFromName(name: string | null | undefined): number | null {
  const found = /^voice-note-(\d{1,4})s\.[a-z0-9]+$/i.exec(name ?? '');
  if (!found) return null;
  const seconds = Number(found[1]);
  return seconds > 0 && seconds <= VOICE_NOTE_MAX_SECONDS ? seconds : null;
}

/** The speed after this one, back to the first after the last. */
export function nextPlaybackRate(rate: number): number {
  const at = PLAYBACK_RATES.indexOf(rate as (typeof PLAYBACK_RATES)[number]);
  return PLAYBACK_RATES[(at + 1) % PLAYBACK_RATES.length]!;
}

/** A speed as a person reads it: `1×`, `1.5×`, `2×`. */
export function rateLabel(rate: number): string {
  return `${rate}×`;
}

/** How much a speaking voice's level is lifted so it reaches across the meter. */
const LEVEL_GAIN = 4;

/**
 * How loud a moment of sound is, from 0 (silence) to 1, from an analyser's
 * waveform bytes (128 is silence). Speech sits low, so the root mean square
 * is lifted to fill the meter; anything louder stops at full.
 */
export function levelOf(samples: Uint8Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) {
    const centred = (sample - 128) / 128;
    sum += centred * centred;
  }
  const rms = Math.sqrt(sum / samples.length);
  return Math.min(1, rms * LEVEL_GAIN);
}

/**
 * What is posted as the comment: the words typed and the words heard, else
 * what to call it, within the length a comment may be.
 */
export function commentWords(typed: string, heard: string, fallback: string): string {
  const parts = [typed.trim(), heard.trim()].filter((part) => part.length > 0);
  const words = parts.length > 0 ? parts.join('\n\n') : fallback;
  if (words.length <= COMMENT_MAX_LENGTH) return words;
  // Cut between characters, never inside one, as the server counts them.
  let kept = '';
  for (const character of words) {
    if (kept.length + character.length > COMMENT_MAX_LENGTH) break;
    kept += character;
  }
  return kept;
}
