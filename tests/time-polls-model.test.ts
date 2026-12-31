import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  bestTimePollOption,
  rankTimePollOptions,
  TIME_POLL_OPTIONS_MAX,
  type TimePollTally,
} from '@robis/shared';
import {
  answeredCount,
  type CandidateRow,
  candidateInstant,
  candidateProblem,
  candidateTimes,
  firstCandidates,
  nextCandidate,
} from '@robis/web/features/meetings/time-polls/time-poll-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { linkOf } from '@robis/worker/notification-mail';

/**
 * The pure parts of "find a time" polls: which candidate time reads as the
 * best, and the times being typed into a new poll, in the maker's own zone.
 */

const tally = (id: string, startsAt: string, yes: number, maybe = 0, no = 0): TimePollTally => ({
  id,
  startsAt,
  yes,
  maybe,
  no,
});

describe('the best time', () => {
  test.each([
    [
      'the most yes wins',
      [tally('a', '2027-01-04T10:00:00Z', 1, 3), tally('b', '2027-01-05T10:00:00Z', 2)],
      'b',
    ],
    [
      'then the most if need be',
      [tally('a', '2027-01-04T10:00:00Z', 2, 0), tally('b', '2027-01-05T10:00:00Z', 2, 1)],
      'b',
    ],
    [
      'then the fewest no',
      [tally('a', '2027-01-04T10:00:00Z', 2, 1, 2), tally('b', '2027-01-05T10:00:00Z', 2, 1, 0)],
      'b',
    ],
    [
      'then the earliest',
      [tally('b', '2027-01-05T10:00:00Z', 1), tally('a', '2027-01-04T10:00:00Z', 1)],
      'a',
    ],
    [
      'none while nobody said yes or if need be',
      [tally('a', '2027-01-04T10:00:00Z', 0, 0, 3), tally('b', '2027-01-05T10:00:00Z', 0)],
      null,
    ],
    ['none for no times at all', [], null],
  ])('%s', (_name, options, best) => {
    expect(bestTimePollOption(options)).toBe(best);
  });

  test('ranks a copy, best first, and leaves the list as it was', () => {
    const options = [
      tally('a', '2027-01-04T10:00:00Z', 0, 1),
      tally('b', '2027-01-05T10:00:00Z', 3),
      tally('c', '2027-01-06T10:00:00Z', 1),
    ];
    expect(rankTimePollOptions(options).map((o) => o.id)).toEqual(['b', 'c', 'a']);
    expect(options.map((o) => o.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('the times being typed', () => {
  const now = new Date(2027, 0, 4, 15, 30);
  const row = (key: number, date: string, time: string): CandidateRow => ({ key, date, time });

  test('a row is the instant it names in the maker’s zone, or nothing while unfinished', () => {
    expect(candidateInstant(row(0, '2027-01-05', '09:15'))?.getTime()).toBe(
      new Date(2027, 0, 5, 9, 15).getTime(),
    );
    expect(candidateInstant(row(0, '', '09:15'))).toBeNull();
    expect(candidateInstant(row(0, '2027-01-05', ''))).toBeNull();
    expect(candidateInstant(row(0, '2027-13-45', '09:15'))).toBeNull();
  });

  test('a new poll opens with tomorrow and the day after, mid morning', () => {
    expect(firstCandidates(now)).toEqual([
      row(0, '2027-01-05', '10:00'),
      row(1, '2027-01-06', '10:00'),
    ]);
  });

  test('one more is the day after the last, at its time, with a key of its own', () => {
    const rows = [row(3, '2027-01-05', '10:00'), row(7, '2027-01-31', '14:30')];
    expect(nextCandidate(rows, now)).toEqual(row(8, '2027-02-01', '14:30'));
    // With the last unfinished, a morning after the rows there are.
    expect(nextCandidate([row(0, '', '')], now)).toEqual(row(1, '2027-01-06', '10:00'));
  });

  test.each([
    ['ready', [row(0, '2027-01-05', '10:00'), row(1, '2027-01-06', '10:00')], null],
    ['unfinished', [row(0, '2027-01-05', '10:00'), row(1, '2027-01-06', '')], 'incomplete'],
    ['only one', [row(0, '2027-01-05', '10:00')], 'tooFew'],
    [
      'too many',
      Array.from({ length: TIME_POLL_OPTIONS_MAX + 1 }, (_, i) =>
        row(i, `2027-02-${String(i + 1).padStart(2, '0')}`, '10:00'),
      ),
      'tooMany',
    ],
    ['one already past', [row(0, '2027-01-04', '09:00'), row(1, '2027-01-06', '10:00')], 'past'],
    ['the same twice', [row(0, '2027-01-05', '10:00'), row(1, '2027-01-05', '10:00')], 'twice'],
  ])('candidate times %s', (_name, rows, problem) => {
    expect(candidateProblem(rows, now)).toBe(problem as never);
  });

  test('are sent as instants, in the order given', () => {
    const rows = [row(0, '2027-01-06', '10:00'), row(1, '2027-01-05', '08:00')];
    expect(candidateTimes(rows)).toEqual([
      new Date(2027, 0, 6, 10).toISOString(),
      new Date(2027, 0, 5, 8).toISOString(),
    ]);
  });

  test('counts who has answered', () => {
    expect(answeredCount([{ answered: true }, { answered: false }, { answered: true }])).toBe(2);
    expect(answeredCount([])).toBe(0);
  });
});

describe('what the trail and the inbox say', () => {
  test('the trail names the poll, in English and Spanish', () => {
    expect(describeEvent('time_poll.created', { title: 'Planning day' })).toBe(
      'asked when people are free for Planning day',
    );
    expect(describeEvent('time_poll.scheduled', { title: 'Planning day' })).toBe(
      'found a time for Planning day',
    );
    expect(describeEvent('time_poll.closed', { title: 'Planning day' }, 'es')).toBe(
      'cerró la encuesta de Planning day',
    );
    expect(describeEvent('time_poll.deleted', { title: 'Planning day' })).toBe(
      'deleted the poll for Planning day',
    );
  });

  test('a poll to answer, and the meeting found, read as who did what', () => {
    const base = { actor: 'Ana', title: 'Planning day', link: 'x' };
    expect(notificationLine({ ...base, kind: 'meeting', change: 'poll' })).toBe(
      'Ana asked when you are free for Planning day',
    );
    expect(notificationLine({ ...base, kind: 'meeting', change: 'scheduled' }, 'es')).toBe(
      'Ana encontró una hora para Planning day',
    );
    const item = {
      kind: 'meeting',
      workspaceId: 'w1',
      actorName: 'Ana',
      payload: { pollId: 'p1', title: 'Planning day', change: 'poll' },
    };
    expect(describeNotification(item, '2027-01-04', 0).did).toBe('asked when you are free for');
    expect(notificationHref(item)).toBe('/workspaces/w1/meetings#time-poll-p1');
    expect(
      linkOf('https://robis.example', { workspaceId: 'w1', kind: 'meeting' }, item.payload),
    ).toBe('https://robis.example/workspaces/w1/meetings#time-poll-p1');
  });
});
