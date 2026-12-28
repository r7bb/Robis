import { describe, expect, test } from 'bun:test';
import { CHECKIN_EVERY_WEEKS_DEFAULT } from '@robis/shared';
import {
  answerFromDraft,
  checkinDraftBox,
  draftFromAnswer,
  draftText,
  EMPTY_DRAFT,
  hoursOf,
  movedText,
  prefillLines,
  readDraft,
  teammatesFrom,
  turnOnSettings,
  withRating,
} from '@robis/web/features/checkins/checkin-model.ts';
import { draftToKeep, draftToRestore } from '@robis/web/lib/kept-draft.ts';

/**
 * The Check ins page without React (D2, D3): what an answer starts from,
 * the half-written answer kept on the device, who is rated, and how a
 * change in a count reads.
 */

const issue = (key: string, title: string) => ({
  ref: { type: 'issue' as const, key, title },
  minutes: null,
});

describe('starting what you did from your record', () => {
  test('a line for each kind of work with anything in it, the first few named', () => {
    const lines = prefillLines([
      {
        category: 'finished',
        count: null,
        items: [
          issue('WEB-1', 'Login'),
          issue('WEB-2', 'Export'),
          issue('WEB-3', 'Search'),
          issue('WEB-4', 'Menus'),
          issue('WEB-5', 'Footer'),
        ],
        total: null,
      },
      { category: 'filed', count: null, items: [], total: null },
      {
        category: 'time',
        count: 12,
        items: [{ ref: { type: 'issue', key: 'WEB-1', title: 'Login' }, minutes: 90 }],
        total: { minutes: 600 },
      },
      {
        category: 'answers',
        count: null,
        items: [{ ref: { type: 'ask' }, minutes: null }],
        total: null,
      },
    ]);
    expect(lines.map((line) => line.category)).toEqual(['finished', 'answers', 'time']);
    expect(lines[0]).toMatchObject({
      count: 5,
      names: ['WEB-1 Login', 'WEB-2 Export', 'WEB-3 Search', 'WEB-4 Menus'],
      more: 1,
    });
    // An ask has no words to name: it is counted only.
    expect(lines[1]).toMatchObject({ count: 1, names: [], more: 1 });
    expect(lines[2]?.minutes).toBe(600);
    expect(hoursOf(600)).toBe(10);
    expect(hoursOf(100)).toBe(1.5);
  });
});

describe('the half-written answer', () => {
  const ben = { userId: 'ben', name: 'Ben', kind: 'human', role: 'MEMBER' };
  const cy = { userId: 'cy', name: 'Cy', kind: 'human', role: 'ADMIN' };

  test('is kept as words and read back, and anything damaged is let go', () => {
    const draft = withRating({ ...EMPTY_DRAFT, did: 'Wrote the brief' }, 'ben', {
      answer: 'partly',
    });
    const kept = draftToKeep(draftText(draft), 1_000);
    expect(kept).not.toBeNull();
    expect(readDraft(draftToRestore(kept, 2_000) ?? '')).toEqual(draft);
    expect(readDraft('not json')).toBeNull();
    expect(readDraft('{"did":1}')).toBeNull();
    expect(readDraft('{"did":"","blockedBy":"","ratings":{"ben":{"answer":"maybe"}}}')).toEqual({
      did: '',
      blockedBy: '',
      ratings: { ben: { answer: null, note: '' } },
      selfAnswer: null,
    });
    expect(checkinDraftBox('r1')).toBe('checkin:r1');
  });

  test('only teammates with an answer picked are sent, notes trimmed and empty ones dropped', () => {
    let draft = withRating(EMPTY_DRAFT, 'ben', { answer: 'yes', note: '  Thanks  ' });
    draft = withRating(draft, 'cy', { note: 'No answer picked' });
    draft = withRating(draft, 'gone', { answer: 'no' });
    expect(answerFromDraft(draft, [ben, cy])).toEqual({
      did: '',
      blockedBy: '',
      selfAnswer: null,
      ratings: [{ rateeId: 'ben', answer: 'yes', note: 'Thanks' }],
    });
    const sent = answerFromDraft(withRating(draft, 'cy', { answer: 'partly', note: ' ' }), [
      ben,
      cy,
    ]);
    expect(sent.ratings[1]).toEqual({ rateeId: 'cy', answer: 'partly', note: null });
    expect(answerFromDraft(draftFromAnswer(sent), [ben, cy])).toEqual(sent);
  });

  test('teammates are the team by name, never you, a guest or an agent', () => {
    const people = [
      cy,
      ben,
      { userId: 'me', name: 'Ada', kind: 'human', role: 'OWNER' },
      { userId: 'gus', name: 'Gus', kind: 'human', role: 'GUEST' },
      { userId: 'bot', name: 'Bot', kind: 'agent', role: 'MEMBER' },
    ];
    expect(teammatesFrom(people, 'me').map((p) => p.userId)).toEqual(['ben', 'cy']);
  });
});

describe('a count that moved', () => {
  test('up, down, or not at all', () => {
    expect(movedText(2)).toBe('+2');
    expect(movedText(-1)).toBe('−1');
    expect(movedText(0)).toBeNull();
  });
});

describe('turning check ins on', () => {
  test('every few weeks, on the weekday kept, on the clock of the browser that turned them on', () => {
    const kept = { everyWeeks: null, weekday: 3, timeZone: 'UTC' };
    expect(turnOnSettings(kept, 'America/New_York')).toEqual({
      everyWeeks: CHECKIN_EVERY_WEEKS_DEFAULT,
      weekday: 3,
      timeZone: 'America/New_York',
    });
  });
});
