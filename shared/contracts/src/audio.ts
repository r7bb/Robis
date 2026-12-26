/**
 * Voice notes: what a recording really is, by its first bytes, and the
 * limits one is held to.
 *
 * Shared by the API, which refuses a file that is not the sound it claims
 * to be, and the browser, which records within the same limits.
 */

export const AUDIO_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg'] as const;
export type AudioType = (typeof AUDIO_TYPES)[number];

/** The longest voice note, in seconds: five minutes. */
export const VOICE_NOTE_MAX_SECONDS = 300;

/** The largest voice note, in bytes: five minutes at well above the rate recorded. */
export const VOICE_NOTE_MAX_BYTES = 8 * 1024 * 1024;

/** How far into a WebM file its "webm" doc type is looked for. */
const WEBM_HEAD = 64;

/** MP4 brands a sound recording is made under (Safari's and Chrome's recorders, and .m4a). */
const MP4_AUDIO_BRANDS = new Set([
  'M4A ',
  'mp41',
  'mp42',
  'isom',
  'iso2',
  'iso4',
  'iso5',
  'iso6',
  'dash',
]);

/**
 * The sound format the bytes are, by their signature, or null. An MP4 that
 * says it is a picture (AVIF, HEIC) is not taken for sound.
 */
export function sniffAudio(bytes: Uint8Array): AudioType | null {
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return ascii(4, WEBM_HEAD).includes('webm') ? 'audio/webm' : null;
  }
  if (ascii(0, 4) === 'OggS') return 'audio/ogg';
  if (ascii(4, 8) === 'ftyp' && MP4_AUDIO_BRANDS.has(ascii(8, 12))) return 'audio/mp4';
  return null;
}

/** The type without its parameters, lower case: `audio/webm;codecs=opus` is `audio/webm`. */
export function baseMediaType(type: string): string {
  return type.split(';')[0]!.trim().toLowerCase();
}

/** Whether a stored attachment is a voice note. */
export function isAudioType(type: string): boolean {
  return baseMediaType(type).startsWith('audio/');
}
