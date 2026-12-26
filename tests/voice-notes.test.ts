import { describe, expect, test } from 'bun:test';
import { audioName, toAudioFile, UnreadableAudioError } from '@robis/api/audio-file';
import {
  baseMediaType,
  COMMENT_MAX_LENGTH,
  isAudioType,
  sniffAudio,
  sniffImage,
  VOICE_NOTE_MAX_BYTES,
  VOICE_NOTE_MAX_SECONDS,
} from '@robis/shared';
import {
  atLimit,
  commentWords,
  formatDuration,
  levelOf,
  nextPlaybackRate,
  pickRecordingType,
  rateLabel,
  secondsFromName,
  secondsLeft,
  uploadTypeOf,
  voiceNoteName,
  voiceSize,
} from '@robis/web/features/voice/voice-note.ts';

/**
 * Voice notes on comments, decided without a browser or a database: the
 * format recorded in, the limits, how the time reads, the file's name, and
 * what the API takes as sound by its first bytes.
 */

const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
/** The first bytes of a WebM recording from Chrome or Firefox: EBML, then its doc type. */
const WEBM = new Uint8Array([
  0x1a,
  0x45,
  0xdf,
  0xa3,
  0x9f,
  0x42,
  0x86,
  0x81,
  0x01,
  0x42,
  0x82,
  0x84,
  ...ascii('webm'),
  0x42,
  0x87,
]);
/** An MP4 sound file: a box size, `ftyp`, then its brand. */
const mp4 = (brand: string) => new Uint8Array([0, 0, 0, 0x20, ...ascii('ftyp'), ...ascii(brand)]);
const OGG = new Uint8Array([...ascii('OggS'), 0, 2, 0, 0]);

describe('what the API takes as a voice note, by its first bytes', () => {
  test('WebM, MP4 sound and Ogg', () => {
    expect(sniffAudio(WEBM)).toBe('audio/webm');
    expect(sniffAudio(mp4('M4A '))).toBe('audio/mp4');
    expect(sniffAudio(mp4('iso5'))).toBe('audio/mp4');
    expect(sniffAudio(mp4('mp42'))).toBe('audio/mp4');
    expect(sniffAudio(OGG)).toBe('audio/ogg');
  });

  test('not a picture in an MP4 box, a Matroska video, a PDF or nothing at all', () => {
    expect(sniffAudio(mp4('avif'))).toBeNull();
    expect(sniffImage(mp4('avif'))).toBe('image/avif');
    expect(sniffAudio(mp4('heic'))).toBeNull();
    const matroska = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...ascii('matroska')]);
    expect(sniffAudio(matroska)).toBeNull();
    expect(sniffAudio(new Uint8Array(ascii('%PDF-1.7')))).toBeNull();
    expect(sniffAudio(new Uint8Array())).toBeNull();
  });

  test('a type is read without its codec, whatever its case', () => {
    expect(baseMediaType('Audio/WebM; codecs=opus')).toBe('audio/webm');
    expect(isAudioType('audio/mp4')).toBe(true);
    expect(isAudioType('image/png')).toBe(false);
  });
});

describe('a voice note attached on the API', () => {
  test('kept as it came, under the type its bytes say, whatever it was named', async () => {
    const stored = await toAudioFile(WEBM, 'voice-note-12s.webm');
    expect(stored).toMatchObject({ contentType: 'audio/webm', extension: 'webm' });
    expect(stored.bytes).toBe(WEBM);
    expect((await toAudioFile(mp4('M4A '), 'voice-note-3s.m4a')).contentType).toBe('audio/mp4');
    expect((await toAudioFile(OGG, undefined)).extension).toBe('ogg');
  });

  test('named for its kind: a wrong extension is put right', () => {
    expect(audioName('voice-note-12s.webm', 'audio/webm')).toBe('voice-note-12s.webm');
    expect(audioName('voice-note-12s.webm', 'audio/mp4')).toBe('voice-note-12s.webm.m4a');
    expect(audioName(undefined, 'audio/ogg')).toBe('document.ogg');
  });

  test('refused: not sound, empty, or larger than a five-minute note needs', async () => {
    await expect(
      toAudioFile(new Uint8Array(ascii('<svg></svg>')), 'x.webm'),
    ).rejects.toBeInstanceOf(UnreadableAudioError);
    await expect(toAudioFile(new Uint8Array(), 'x.webm')).rejects.toBeInstanceOf(
      UnreadableAudioError,
    );
    const huge = new Uint8Array(VOICE_NOTE_MAX_BYTES + 1);
    huge.set(WEBM);
    await expect(toAudioFile(huge, 'x.webm')).rejects.toBeInstanceOf(UnreadableAudioError);
  });
});

describe('recording a voice note in the browser', () => {
  test('Opus in WebM where the browser can, MP4 where only that is there (Safari), else none', () => {
    const chrome = (type: string) => type.startsWith('audio/webm');
    expect(pickRecordingType(chrome)).toBe('audio/webm;codecs=opus');
    expect(pickRecordingType((type) => type === 'audio/mp4')).toBe('audio/mp4');
    expect(pickRecordingType(() => false)).toBeNull();
    expect(
      pickRecordingType(() => {
        throw new Error('unknown type');
      }),
    ).toBeNull();
  });

  test('sent under the type without its codec, and only a type the API takes', () => {
    expect(uploadTypeOf('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(uploadTypeOf('audio/mp4')).toBe('audio/mp4');
    expect(uploadTypeOf('video/webm')).toBeNull();
  });

  test('stops at five minutes', () => {
    expect(VOICE_NOTE_MAX_SECONDS).toBe(300);
    expect(atLimit(299.9)).toBe(false);
    expect(atLimit(300)).toBe(true);
    expect(secondsLeft(0)).toBe(300);
    expect(secondsLeft(299.2)).toBe(1);
    expect(secondsLeft(400)).toBe(0);
  });

  test('sent only when there is something in it and it is within the size', () => {
    expect(voiceSize(0)).toBe('empty');
    expect(voiceSize(2_000_000)).toBe('ok');
    expect(voiceSize(VOICE_NOTE_MAX_BYTES)).toBe('ok');
    expect(voiceSize(VOICE_NOTE_MAX_BYTES + 1)).toBe('tooLarge');
  });

  test('the level meter is still in silence and full when loud', () => {
    expect(levelOf(new Uint8Array(128).fill(128))).toBe(0);
    expect(levelOf(new Uint8Array())).toBe(0);
    const loud = new Uint8Array(128).map((_, i) => (i % 2 === 0 ? 255 : 0));
    expect(levelOf(loud)).toBe(1);
    const speech = new Uint8Array(128).map((_, i) => (i % 2 === 0 ? 140 : 116));
    expect(levelOf(speech)).toBeGreaterThan(0.2);
    expect(levelOf(speech)).toBeLessThan(1);
  });
});

describe('a voice note’s time, name and words', () => {
  test('time reads as a player’s clock', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(7.9)).toBe('0:07');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(300)).toBe('5:00');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(formatDuration(-3)).toBe('0:00');
  });

  test('its name carries its length, read back by the player', () => {
    expect(voiceNoteName(63.4, 'audio/webm')).toBe('voice-note-63s.webm');
    expect(voiceNoteName(12, 'audio/mp4')).toBe('voice-note-12s.m4a');
    expect(secondsFromName('voice-note-63s.webm')).toBe(63);
    expect(secondsFromName('voice-note-0s.webm')).toBeNull();
    expect(secondsFromName('voice-note-9999s.webm')).toBeNull();
    expect(secondsFromName('holiday.m4a')).toBeNull();
    expect(secondsFromName(null)).toBeNull();
  });

  test('speeds go 1×, 1.5×, 2× and round again', () => {
    expect(nextPlaybackRate(1)).toBe(1.5);
    expect(nextPlaybackRate(1.5)).toBe(2);
    expect(nextPlaybackRate(2)).toBe(1);
    expect(nextPlaybackRate(3)).toBe(1);
    expect(rateLabel(1.5)).toBe('1.5×');
  });

  test('the comment is what was typed, then what was said, else the note’s name', () => {
    expect(commentWords('', ' The build is green now. ', 'Voice note')).toBe(
      'The build is green now.',
    );
    expect(commentWords('Quick update', 'The build is green', 'Voice note')).toBe(
      'Quick update\n\nThe build is green',
    );
    expect(commentWords('  ', '', 'Voice note')).toBe('Voice note');
  });

  test('never longer than a comment may be, and never cut inside a character', () => {
    const long = commentWords('a'.repeat(COMMENT_MAX_LENGTH - 1), '😀😀', 'Voice note');
    expect(long.length).toBeLessThanOrEqual(COMMENT_MAX_LENGTH);
    expect(long.endsWith('\n')).toBe(true);
    expect(long).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});
