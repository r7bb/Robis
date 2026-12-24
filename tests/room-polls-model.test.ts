import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isRoomPollClosed,
  ROOM_POLL_OPEN_MAX_DAYS,
  ROOM_POLL_OPTION_MAX_LENGTH,
  ROOM_POLL_OPTIONS_MAX,
  roomPollClosesProblem,
  roomPollCountLine,
  roomPollOptionsProblem,
  roomPollPicksProblem,
  sharePercent,
  tallyRoomPoll,
  togglePick,
} from '@robis/shared';
import {
  filledAnswers,
  type PollDraft,
  pollClosesAt,
  pollDraftProblem,
  pollPickStart,
  type RoomPoll,
  whoChose,
  withPoll,
} from '@robis/web/features/chat/poll-model.ts';
import type { MessagePage } from '@robis/web/features/chat/types.ts';

/**
 * Polls in chat rooms, the rules alone: which answers a poll may have, when
 * it is closed, which picks a vote may hold, how a tap changes them, and how
 * the votes are counted and said.
 */

const DAY = 86_400_000;

describe('the answers a poll may have', () => {
  test('two to ten, trimmed, are fine', () => {
    expect(roomPollOptionsProblem(['Tuesday', 'Thursday'])).toBeNull();
    expect(roomPollOptionsProblem(['  Tea  ', 'Coffee', 'Water'])).toBeNull();
    const ten = Array.from({ length: ROOM_POLL_OPTIONS_MAX }, (_, i) => `Answer ${i + 1}`);
    expect(roomPollOptionsProblem(ten)).toBeNull();
  });

  test('fewer than two or more than ten are refused', () => {
    expect(roomPollOptionsProblem([])).toMatch(/at least 2/);
    expect(roomPollOptionsProblem(['Only one'])).toMatch(/at least 2/);
    const eleven = Array.from({ length: ROOM_POLL_OPTIONS_MAX + 1 }, (_, i) => `Answer ${i}`);
    expect(roomPollOptionsProblem(eleven)).toMatch(/at most 10/);
  });

  test('a blank, an overlong or a repeated answer is refused', () => {
    expect(roomPollOptionsProblem(['Yes', '   '])).toMatch(/blank/);
    expect(roomPollOptionsProblem(['Yes', 'N'.repeat(ROOM_POLL_OPTION_MAX_LENGTH + 1)])).toMatch(
      /100 characters/,
    );
    // Told apart by case alone is still the same answer.
    expect(roomPollOptionsProblem(['Yes', 'yes'])).toMatch(/once/);
    expect(roomPollOptionsProblem(['Yes ', ' Yes'])).toMatch(/once/);
  });

  test('answers that only look different are the same answer', () => {
    // Full-width letters, a run of spaces and a composed accent all read alike.
    expect(roomPollOptionsProblem(['Friday', 'Ｆｒｉｄａｙ'])).toMatch(/once/);
    expect(roomPollOptionsProblem(['Next week', 'Next   week'])).toMatch(/once/);
    expect(roomPollOptionsProblem(['Café', 'Café'])).toMatch(/once/);
    expect(roomPollOptionsProblem(['Cafe', 'Café'])).toBeNull();
  });
});

describe('when a poll closes', () => {
  const now = new Date('2026-12-23T12:00:00Z');

  test('a closing time must be ahead, and within the month', () => {
    expect(roomPollClosesProblem(new Date(now.getTime() + 3_600_000), now)).toBeNull();
    expect(roomPollClosesProblem(new Date(now.getTime() - 1000), now)).toMatch(/from now/);
    expect(roomPollClosesProblem(now, now)).toMatch(/from now/);
    expect(
      roomPollClosesProblem(new Date(now.getTime() + ROOM_POLL_OPEN_MAX_DAYS * DAY), now),
    ).toBeNull();
    expect(
      roomPollClosesProblem(new Date(now.getTime() + ROOM_POLL_OPEN_MAX_DAYS * DAY + 1000), now),
    ).toMatch(/30 days/);
  });

  test('open until closed by its creator or its time comes', () => {
    const open = { closedAt: null, closesAt: null };
    expect(isRoomPollClosed(open, now)).toBe(false);
    expect(isRoomPollClosed({ ...open, closedAt: '2026-12-23T11:00:00Z' }, now)).toBe(true);
    expect(isRoomPollClosed({ ...open, closesAt: '2026-12-23T12:30:00Z' }, now)).toBe(false);
    expect(isRoomPollClosed({ ...open, closesAt: '2026-12-23T12:00:00Z' }, now)).toBe(true);
    expect(isRoomPollClosed({ ...open, closesAt: new Date('2026-12-23T11:59:00Z') }, now)).toBe(
      true,
    );
  });
});

describe('the picks a vote may hold', () => {
  const answers = ['a', 'b', 'c'];

  test('none takes a vote back; one is always fine', () => {
    expect(roomPollPicksProblem([], answers, false)).toBeNull();
    expect(roomPollPicksProblem(['b'], answers, false)).toBeNull();
  });

  test('more than one only where the poll allows it', () => {
    expect(roomPollPicksProblem(['a', 'c'], answers, false)).toMatch(/one answer/);
    expect(roomPollPicksProblem(['a', 'c'], answers, true)).toBeNull();
  });

  test('an answer from elsewhere, or one twice, is refused', () => {
    expect(roomPollPicksProblem(['z'], answers, true)).toMatch(/not an answer/);
    expect(roomPollPicksProblem(['a', 'a'], answers, true)).toMatch(/once/);
  });
});

describe('what a tap on an answer does', () => {
  test('with one answer: picks it, moves to another, or takes it back', () => {
    expect(togglePick([], 'a', false)).toEqual(['a']);
    expect(togglePick(['a'], 'b', false)).toEqual(['b']);
    expect(togglePick(['a'], 'a', false)).toEqual([]);
  });

  test('with more than one: adds or takes away that answer alone', () => {
    expect(togglePick(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(togglePick(['a', 'b'], 'a', true)).toEqual(['b']);
  });

  test('never changes the picks it was given', () => {
    const picks = Object.freeze(['a']);
    togglePick(picks, 'b', true);
    expect(picks).toEqual(['a']);
  });
});

describe('counting', () => {
  test('each answer’s share is of the people who voted', () => {
    const tally = tallyRoomPoll([
      { id: 'a', voterIds: ['u1', 'u2'] },
      { id: 'b', voterIds: ['u2'] },
      { id: 'c', voterIds: [] },
    ]);
    // Two people voted, one of them twice (a poll with more than one answer).
    expect(tally.voters).toBe(2);
    expect(tally.options).toEqual([
      { id: 'a', votes: 2, share: 1 },
      { id: 'b', votes: 1, share: 0.5 },
      { id: 'c', votes: 0, share: 0 },
    ]);
  });

  test('no votes is no share, never a division by nought', () => {
    const tally = tallyRoomPoll([
      { id: 'a', voterIds: [] },
      { id: 'b', voterIds: [] },
    ]);
    expect(tally.voters).toBe(0);
    expect(tally.options.map((option) => option.share)).toEqual([0, 0]);
  });

  test('a share reads as a whole percentage', () => {
    expect(sharePercent(0)).toBe(0);
    expect(sharePercent(1 / 3)).toBe(33);
    expect(sharePercent(2 / 3)).toBe(67);
    expect(sharePercent(1)).toBe(100);
  });

  test('the count line says how many people, and whether it is closed', () => {
    expect(roomPollCountLine(0, false)).toBe('No votes yet');
    expect(roomPollCountLine(1, false)).toBe('1 person voted');
    expect(roomPollCountLine(3, false)).toBe('3 people voted');
    expect(roomPollCountLine(3, true)).toBe('Closed. 3 people voted');
    expect(roomPollCountLine(0, true)).toBe('Closed. No votes');
  });
});

describe('starting one from the message box', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const draft = (over: Partial<PollDraft> = {}): PollDraft => ({
    question: 'Which day?',
    answers: ['Tuesday', 'Thursday', ''],
    close: 'never',
    closeAt: '',
    ...over,
  });

  test('empty answer boxes are left out, the rest trimmed', () => {
    expect(filledAnswers([' Tea ', '', '  ', 'Coffee'])).toEqual(['Tea', 'Coffee']);
  });

  test('a question and two answers are enough', () => {
    expect(pollDraftProblem(draft(), now)).toBeNull();
    expect(pollDraftProblem(draft({ question: '  ' }), now)).toMatch(/question/);
    expect(pollDraftProblem(draft({ answers: ['Tuesday', '', ''] }), now)).toMatch(/at least 2/);
    expect(pollDraftProblem(draft({ answers: ['Tuesday', 'tuesday'] }), now)).toMatch(/once/);
  });

  test('a closing time is a while from now, or one picked', () => {
    expect(pollClosesAt('never', '', now)).toBeNull();
    expect(pollClosesAt('hour', '', now)?.toISOString()).toBe('2026-12-23T13:00:00.000Z');
    expect(pollClosesAt('week', '', now)?.toISOString()).toBe('2026-12-30T12:00:00.000Z');
    expect(pollClosesAt('at', '', now)).toBeNull();
    expect(pollClosesAt('at', 'not a time', now)).toBeNull();
    expect(pollClosesAt('at', '2026-12-24T09:30', now)).toEqual(new Date('2026-12-24T09:30'));
  });

  test('a picked time must be given, and be ahead', () => {
    expect(pollDraftProblem(draft({ close: 'at' }), now)).toMatch(/Pick when/);
    expect(pollDraftProblem(draft({ close: 'at', closeAt: '2020-01-01T09:00' }), now)).toMatch(
      /from now/,
    );
    expect(pollDraftProblem(draft({ close: 'at', closeAt: '2026-12-25T09:00' }), now)).toBeNull();
  });
});

describe('who chose an answer, in words', () => {
  const names: Record<string, string> = { u1: 'Ana', u2: 'Ben', u3: 'Cal', u4: 'Dee' };
  const nameOf = (id: string) => names[id] ?? 'someone';

  test('a few by name, the rest as a count', () => {
    expect(whoChose([], 0, nameOf)).toBe('');
    expect(whoChose(['u1'], 1, nameOf)).toBe('Ana');
    expect(whoChose(['u1', 'u2'], 2, nameOf)).toBe('Ana and Ben');
    expect(whoChose(['u1', 'u2', 'u3'], 3, nameOf)).toBe('Ana, Ben and Cal');
    // Only the first few ids are sent: the count says how many more.
    expect(whoChose(['u1', 'u2', 'u3', 'u4'], 20, nameOf)).toBe('Ana, Ben, Cal and 17 more');
  });
});

describe('a fresh copy of a poll in the room’s history', () => {
  const poll = (voters: number): RoomPoll => ({
    multiple: false,
    closesAt: null,
    closedAt: null,
    closed: false,
    voters,
    options: [],
  });
  const message = (id: string) =>
    ({ id, poll: poll(0) }) as unknown as MessagePage['messages'][number];

  test('replaces that message’s poll alone, leaving the rest as they were', () => {
    const first = { messages: [message('m1'), message('m2')], nextCursor: null };
    const second = { messages: [message('m3')], nextCursor: null };
    const data = { pages: [first, second], pageParams: [undefined, 'c'] };
    const next = withPoll(data, 'm2', poll(4))!;
    expect(next.pages[0]!.messages[1]!.poll?.voters).toBe(4);
    expect(next.pages[0]!.messages[0]).toBe(first.messages[0]!);
    expect(next.pages[1]).toBe(second);
    // The history given is not changed.
    expect(first.messages[1]!.poll?.voters).toBe(0);
    expect(withPoll(undefined, 'm2', poll(1))).toBeUndefined();
  });
});

describe('a poll closing at a time picked', () => {
  test('starts at nine the next morning, which is a time the poll may close', () => {
    const now = new Date(2026, 11, 24, 16, 40);
    const start = pollPickStart(now);
    expect(start).toBe('2026-12-25T09:00');
    expect(
      pollDraftProblem(
        { question: 'Lunch?', answers: ['Yes', 'No'], close: 'at', closeAt: start },
        now,
      ),
    ).toBeNull();
  });

  test('just after midnight it is still the next day, not that same morning', () => {
    expect(pollPickStart(new Date(2026, 11, 31, 0, 5))).toBe('2027-01-01T09:00');
  });

  test('the form fills it in when the choice is made and the field is empty', () => {
    const form = readFileSync(
      join(import.meta.dir, '../frontend/features/chat/poll-form.tsx'),
      'utf8',
    );
    expect(form).toMatch(/next === 'at' && !closeAt\) setCloseAt\(pollPickStart\(new Date\(\)\)\)/);
  });
});
