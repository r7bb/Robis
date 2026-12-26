import { type AudioType, sniffAudio, VOICE_NOTE_MAX_BYTES } from '@robis/shared';
import { cleanName } from './file-names.ts';

/**
 * Turning an uploaded voice note into an attachment. A recording from the
 * browser carries no location or device details to strip, so it is kept
 * as it came; what is checked is that its first bytes are one of the sound
 * formats browsers record (WebM, MP4, Ogg), whatever it was labelled, and
 * that it is within the size a five-minute note needs. It is stored under
 * the type its bytes say, and served as a download with `nosniff`, so a
 * player plays it and nothing in it runs on the API's address.
 */

export class UnreadableAudioError extends Error {}

/** The types a voice note can be sent as, a parser for each. */
export const AUDIO_UPLOAD_TYPES = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/x-m4a'] as const;

/** The extensions each kind is kept under, the first its own. */
const EXTENSIONS: Record<AudioType, readonly string[]> = {
  'audio/webm': ['webm'],
  'audio/mp4': ['m4a', 'mp4'],
  'audio/ogg': ['ogg', 'oga', 'opus'],
};

/** A voice note's name, ending in one of its kind's extensions (see `cleanName`). */
export function audioName(raw: string | undefined, type: AudioType): string {
  return cleanName(raw, EXTENSIONS[type]);
}

export type ProcessedAudio = { bytes: Uint8Array; contentType: AudioType; extension: string };

/** Check an uploaded voice note is sound, and return it as it came. */
export async function toAudioFile(
  input: Uint8Array,
  name: string | undefined,
): Promise<ProcessedAudio> {
  if (input.byteLength === 0) throw new UnreadableAudioError('That recording is empty');
  if (input.byteLength > VOICE_NOTE_MAX_BYTES) {
    throw new UnreadableAudioError('That recording is larger than 8 MB');
  }
  const type = sniffAudio(input);
  if (!type) {
    throw new UnreadableAudioError('Attach a voice note recorded as WebM, MP4 or Ogg');
  }
  const extension = audioName(name, type).split('.').pop()!;
  return { bytes: input, contentType: type, extension };
}
