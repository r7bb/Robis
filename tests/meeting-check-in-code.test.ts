import { describe, expect, test } from 'bun:test';
import { checkInCodeHash, checkInCodeMatches, makeCheckInCode } from '@robis/api/meeting-check-in';
import {
  CHECK_IN_CODE_ALPHABET,
  CHECK_IN_CODE_LENGTH,
  checkInCodeShown,
  isCheckInCode,
  normaliseCheckInCode,
} from '@robis/shared';

/**
 * The code a chair shows the room for self check-in: six characters from
 * an alphabet with nothing easy to mistake (no 0 and O, no 1, I and L),
 * typed loosely and normalised, kept only as a hash bound to its meeting,
 * and compared without a shortcut for a code of the wrong shape.
 */

const MEETING = '0b6f3c1e-8f53-4d2a-9b1e-3f7a5c2d1e90';
const OTHER_MEETING = '5d0c2b7a-1e4f-4a3b-8c9d-0e1f2a3b4c5d';

describe('the alphabet', () => {
  test('has no characters that are easy to mistake for one another', () => {
    for (const char of ['0', 'O', '1', 'I', 'L']) {
      expect(CHECK_IN_CODE_ALPHABET).not.toContain(char);
    }
  });

  test('is capitals and digits, each once', () => {
    expect(CHECK_IN_CODE_ALPHABET).toMatch(/^[A-Z2-9]+$/);
    expect(new Set(CHECK_IN_CODE_ALPHABET).size).toBe(CHECK_IN_CODE_ALPHABET.length);
  });
});

describe('making a code', () => {
  test('draws six characters from the alphabet, different each time', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const code = makeCheckInCode();
      expect(code).toHaveLength(CHECK_IN_CODE_LENGTH);
      expect(isCheckInCode(code)).toBe(true);
      codes.add(code);
    }
    // 31^6 codes: two hundred draws all but never repeat.
    expect(codes.size).toBeGreaterThan(195);
  });
});

describe('normalising what was typed', () => {
  test('upper-cases and drops spaces and dashes', () => {
    expect(normaliseCheckInCode('  abc-def ')).toBe('ABCDEF');
    expect(normaliseCheckInCode('ab c\tde-f')).toBe('ABCDEF');
    expect(normaliseCheckInCode('ABC DEF')).toBe('ABCDEF');
  });

  test('keeps anything else, for the shape check to refuse', () => {
    expect(isCheckInCode(normaliseCheckInCode('abc.def'))).toBe(false);
    expect(isCheckInCode(normaliseCheckInCode('0O1IL2'))).toBe(false);
    expect(isCheckInCode(normaliseCheckInCode('ABCDE'))).toBe(false);
    expect(isCheckInCode(normaliseCheckInCode('ABCDEFG'))).toBe(false);
    expect(isCheckInCode(normaliseCheckInCode('abc def'))).toBe(true);
  });
});

describe('showing a code', () => {
  test('splits it in two halves, which the check-in field takes back', () => {
    expect(checkInCodeShown('ABCDEF')).toBe('ABC DEF');
    expect(normaliseCheckInCode(checkInCodeShown('ABCDEF'))).toBe('ABCDEF');
  });
});

describe('matching a code', () => {
  test('matches the code it was made from, however it is typed', () => {
    const hash = checkInCodeHash(MEETING, 'K7PQ3X');
    expect(checkInCodeMatches(MEETING, 'K7PQ3X', hash)).toBe(true);
    expect(checkInCodeMatches(MEETING, ' k7p-q3x ', hash)).toBe(true);
  });

  test('refuses another code, and a code of the wrong shape', () => {
    const hash = checkInCodeHash(MEETING, 'K7PQ3X');
    expect(checkInCodeMatches(MEETING, 'K7PQ3Y', hash)).toBe(false);
    expect(checkInCodeMatches(MEETING, 'K7PQ3', hash)).toBe(false);
    expect(checkInCodeMatches(MEETING, '', hash)).toBe(false);
  });

  test('is bound to its meeting: the same code elsewhere does not match', () => {
    const hash = checkInCodeHash(MEETING, 'K7PQ3X');
    expect(checkInCodeHash(OTHER_MEETING, 'K7PQ3X')).not.toBe(hash);
    expect(checkInCodeMatches(OTHER_MEETING, 'K7PQ3X', hash)).toBe(false);
  });

  test('keeps no trace of the code in its hash', () => {
    const hash = checkInCodeHash(MEETING, 'K7PQ3X');
    expect(hash).toHaveLength(43);
    expect(hash).not.toContain('K7PQ3X');
  });
});
