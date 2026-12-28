import { describe, expect, test } from 'bun:test';
import { CHECKIN_ANSWERS, LOCALES } from '@robis/shared';
import {
  isPracticeDone,
  PRACTICE_SAMPLE_SIZE,
  type PracticeState,
  practiceAnswer,
  practiceTeammates,
  START_PRACTICE,
  sameAsYou,
} from '@robis/web/features/checkins/checkin-practice.ts';

/**
 * Rater practice: three made-up teammates, rated on the check in question
 * before a person’s first real round, each followed by an example spread
 * of answers written by Robis and a line on what to look for. Plain words
 * in English and Spanish, kept in step.
 */

const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean).length;

describe('the made-up teammates', () => {
  test('three of them, the same three in every language', () => {
    const ids = LOCALES.map((locale) => practiceTeammates(locale).map((mate) => mate.id));
    expect(ids[0]).toEqual(['carrying', 'quiet', 'missed']);
    for (const other of ids) expect(other).toEqual(ids[0]!);
  });

  test('each is described in two or three sentences, with a line on what to look for', () => {
    for (const locale of LOCALES) {
      for (const mate of practiceTeammates(locale)) {
        expect(sentences(mate.about)).toBeGreaterThanOrEqual(2);
        expect(sentences(mate.about)).toBeLessThanOrEqual(3);
        expect(mate.name.length).toBeGreaterThan(0);
        expect(mate.lookFor.length).toBeGreaterThan(0);
        expect(mate.lookFor).not.toContain('\n');
      }
    }
  });

  test('the example spreads add up to the same sample, in every language alike', () => {
    for (const locale of LOCALES) {
      for (const [at, mate] of practiceTeammates(locale).entries()) {
        const total = CHECKIN_ANSWERS.reduce((sum, answer) => sum + mate.sample[answer], 0);
        expect(total).toBe(PRACTICE_SAMPLE_SIZE);
        expect(mate.sample).toEqual(practiceTeammates('en')[at]!.sample);
      }
    }
  });

  test('they vary: the one who missed meetings is mostly rated partly or no, the others mostly yes', () => {
    const [carrying, quiet, missed] = practiceTeammates('en');
    const most = (sample: Record<string, number>) =>
      Object.entries(sample).sort((a, b) => b[1] - a[1])[0]![0];
    expect(most(carrying!.sample)).toBe('yes');
    expect(most(quiet!.sample)).toBe('yes');
    expect(most(missed!.sample)).not.toBe('yes');
  });

  test('no real names: the English names are Teammate A to C', () => {
    expect(practiceTeammates('en').map((mate) => mate.name)).toEqual([
      'Teammate A',
      'Teammate B',
      'Teammate C',
    ]);
  });

  test('the copy keeps the house rules: no long dashes, curly apostrophes in English', () => {
    for (const locale of LOCALES) {
      for (const mate of practiceTeammates(locale)) {
        for (const text of [mate.name, mate.about, mate.lookFor]) {
          expect(text).not.toMatch(/[\u2013\u2014]/);
          expect(text).not.toContain("'");
        }
      }
    }
    expect(practiceTeammates('en').some((mate) => mate.about.includes('’'))).toBe(true);
  });
});

describe('a practice run', () => {
  test('how many in the example chose what you chose', () => {
    const [, , missed] = practiceTeammates('en');
    expect(sameAsYou(missed!.sample, 'partly')).toBe(missed!.sample.partly);
  });

  test('done once every made-up teammate has an answer; answers are kept only in the run', () => {
    let state: PracticeState = START_PRACTICE;
    expect(isPracticeDone(state)).toBe(false);
    state = practiceAnswer(state, 'carrying', 'yes');
    state = practiceAnswer(state, 'quiet', 'partly');
    expect(isPracticeDone(state)).toBe(false);
    const before = state;
    state = practiceAnswer(state, 'missed', 'no');
    expect(isPracticeDone(state)).toBe(true);
    // A new state each time: the one before is left as it was.
    expect(before.answers.missed).toBeUndefined();
    expect(state.answers).toEqual({ carrying: 'yes', quiet: 'partly', missed: 'no' });
  });
});
