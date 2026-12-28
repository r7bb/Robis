import { describe, expect, test } from 'bun:test';
import { type CheckinCounts, compareSelf, resultOf, selfViewOf } from '@robis/shared';
import {
  answerFromDraft,
  draftFromAnswer,
  draftText,
  EMPTY_DRAFT,
  readDraft,
} from '@robis/web/features/checkins/checkin-model.ts';

/**
 * Your own view beside your teammates’: each person also answers the
 * question about themselves, and once a round is over sees their own
 * answer beside the counts of their teammates’, with one plain line. The
 * rule is the middle of the teammates’ answers on the scale no, partly,
 * yes: below it they rated you higher, above it lower, at it (or between
 * the two middle answers) about the same.
 */

const counts = (yes: number, partly: number, no: number): CheckinCounts => ({ yes, partly, no });

describe('the comparison rule', () => {
  test('your answer at the middle of theirs is about the same', () => {
    expect(compareSelf('partly', counts(1, 3, 1))).toBe('same');
    expect(compareSelf('yes', counts(3, 0, 0))).toBe('same');
    expect(compareSelf('no', counts(0, 1, 4))).toBe('same');
  });

  test('your answer below the middle of theirs: they rated you higher than you did', () => {
    expect(compareSelf('partly', counts(3, 1, 0))).toBe('higher');
    expect(compareSelf('no', counts(0, 3, 1))).toBe('higher');
    expect(compareSelf('no', counts(4, 0, 1))).toBe('higher');
  });

  test('your answer above the middle of theirs: they rated you lower than you did', () => {
    expect(compareSelf('yes', counts(1, 3, 0))).toBe('lower');
    expect(compareSelf('yes', counts(1, 0, 3))).toBe('lower');
    expect(compareSelf('partly', counts(0, 1, 3))).toBe('lower');
  });

  test('with an even number, an answer between the two middle answers is about the same', () => {
    // In order: partly, partly, yes, yes; the middle two are partly and yes.
    expect(compareSelf('partly', counts(2, 2, 0))).toBe('same');
    expect(compareSelf('yes', counts(2, 2, 0))).toBe('same');
    expect(compareSelf('no', counts(2, 2, 0))).toBe('higher');
    // In order: no, no, yes, yes; partly sits between the middle two.
    expect(compareSelf('partly', counts(2, 0, 2))).toBe('same');
  });

  test('with one of each answer, the middle is partly', () => {
    // In order: no, partly, yes.
    expect(compareSelf('yes', counts(1, 1, 1))).toBe('lower');
    expect(compareSelf('partly', counts(1, 1, 1))).toBe('same');
  });

  test('no teammates’ answers, no comparison', () => {
    expect(compareSelf('yes', counts(0, 0, 0))).toBeNull();
  });
});

describe('what the person sees of it', () => {
  const shown = resultOf([
    { answer: 'yes', note: null },
    { answer: 'yes', note: null },
    { answer: 'partly', note: null },
  ]);

  test('with counts shown, their own answer and the line', () => {
    expect(selfViewOf('partly', shown)).toEqual({ answer: 'partly', verdict: 'higher' });
    expect(selfViewOf('yes', shown)).toEqual({ answer: 'yes', verdict: 'same' });
  });

  test('below the minimum, only their own answer: no line that could hint at the counts', () => {
    const few = resultOf([{ answer: 'no', note: null }]);
    expect(few.state).toBe('few');
    expect(selfViewOf('yes', few)).toEqual({ answer: 'yes', verdict: null });
    expect(selfViewOf('yes', resultOf([]))).toEqual({ answer: 'yes', verdict: null });
  });

  test('no answer of their own, no line', () => {
    expect(selfViewOf(null, shown)).toEqual({ answer: null, verdict: null });
  });
});

describe('the answer as it is written', () => {
  test('your own answer goes with the rest, and clearing it sends null to clear it', () => {
    const draft = { ...EMPTY_DRAFT, did: 'Wrote it', selfAnswer: 'partly' as const };
    expect(answerFromDraft(draft, []).selfAnswer).toBe('partly');
    expect(answerFromDraft(EMPTY_DRAFT, []).selfAnswer).toBeNull();
  });

  test('a sent answer fills it back in; one from before it existed leaves it out, so it is kept', () => {
    const sent = { did: 'a', blockedBy: 'b', ratings: [], selfAnswer: 'yes' as const };
    expect(draftFromAnswer(sent).selfAnswer).toBe('yes');
    const older = draftFromAnswer({ did: 'a', blockedBy: 'b', ratings: [] });
    expect('selfAnswer' in older).toBe(false);
    // Sent on, the field stays out: the server keeps what it has.
    expect('selfAnswer' in answerFromDraft(older, [])).toBe(false);
  });

  test('kept on the device and read back, an older or damaged draft leaves it out', () => {
    const draft = { ...EMPTY_DRAFT, selfAnswer: 'no' as const };
    expect(readDraft(draftText(draft))?.selfAnswer).toBe('no');
    expect(readDraft(draftText(EMPTY_DRAFT))?.selfAnswer).toBeNull();
    const older = readDraft(JSON.stringify({ did: 'x', blockedBy: '', ratings: {} }));
    expect(older).not.toBeNull();
    expect('selfAnswer' in older!).toBe(false);
    const damaged = readDraft(
      JSON.stringify({ did: 'x', blockedBy: '', ratings: {}, selfAnswer: 'maybe' }),
    );
    expect('selfAnswer' in damaged!).toBe(false);
  });
});
