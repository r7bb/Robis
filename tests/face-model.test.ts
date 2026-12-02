import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The face filters' model is a binary committed to the repository and read
 * by native code in the browser, so a changed file must be a deliberate,
 * reviewed change: its hash is the one THIRD_PARTY_NOTICES.md records.
 */

const ROOT = join(import.meta.dir, '..');
const MODEL = join(ROOT, 'frontend/public/vendor/mediapipe/face_landmarker.task');

describe('the face model', () => {
  test('is the file the notices record, byte for byte', () => {
    const hash = new Bun.CryptoHasher('sha256').update(readFileSync(MODEL)).digest('hex');
    const notices = readFileSync(join(ROOT, 'THIRD_PARTY_NOTICES.md'), 'utf8');
    expect(notices).toContain(hash);
    expect(hash).toBe('64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff');
  });
});
