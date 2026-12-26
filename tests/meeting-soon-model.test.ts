import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  awayAt,
  headsUpOvertaken,
  MEETING_SOON_LEAD_MINUTES,
  meetingSoonKey,
  meetingSoonSaying,
  NOTIFICATION_KINDS,
  startsSoon,
  UNMAILED_KINDS,
} from '@robis/shared';
import { cardPlace } from '@robis/web/lib/catch-up-deck.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import {
  priorityGlance,
  type Rankable,
  rankPriority,
  whyPriority,
} from '@robis/web/lib/priority-inbox.ts';

/**
 * A heads-up before a meeting starts: which occurrences are due at a
 * moment, in UTC whatever the zones, how each is named once, and how the
 * notice reads in the inbox, in Priority and in a mail line.
 */

const at = (iso: string) => new Date(iso);
/** Starts as ISO strings without milliseconds, as written here. */
const iso = (dates: Date[]) => dates.map((d) => d.toISOString().replace('.000Z', 'Z'));

const oneOff = (startsAt: string) => ({
  startsAt: at(startsAt),
  durationMinutes: 30,
  timeZone: 'UTC',
  repeatCount: null,
});

describe('which occurrences are due', () => {
  const start = '2026-12-23T14:00:00Z';
  const due = (now: string) => iso(startsSoon(oneOff(start), at(now)));

  test('a one-off is due from ten minutes before, both ends included', () => {
    expect(MEETING_SOON_LEAD_MINUTES).toBe(10);
    expect(due('2026-12-23T13:49:59Z')).toEqual([]);
    expect(due('2026-12-23T13:50:00Z')).toEqual([start]);
    expect(due('2026-12-23T13:55:00Z')).toEqual([start]);
    expect(due('2026-12-23T14:00:00Z')).toEqual([start]);
  });

  test('one that began more than a minute ago is passed over, as after downtime', () => {
    expect(due('2026-12-23T14:01:00Z')).toEqual([start]);
    expect(due('2026-12-23T14:01:01Z')).toEqual([]);
    expect(due('2026-12-23T14:20:00Z')).toEqual([]);
  });

  test('each week of a repeat is due in its turn, and none past the last', () => {
    const weekly = { ...oneOff(start), repeatCount: 3 };
    const third = '2027-01-06T14:00:00Z';
    expect(iso(startsSoon(weekly, at('2027-01-06T13:52:00Z')))).toEqual([third]);
    expect(iso(startsSoon(weekly, at('2026-12-30T13:52:00Z')))).toEqual(['2026-12-30T14:00:00Z']);
    // A fourth week would be on the 13th: there is none.
    expect(startsSoon(weekly, at('2027-01-13T13:52:00Z'))).toEqual([]);
  });

  test('a repeat keeps its time in its own zone across a clock change, so the UTC instant moves', () => {
    // 09:00 in London: 08:00 UTC in summer time, 09:00 UTC once the clocks go back.
    const london = {
      startsAt: at('2026-10-19T08:00:00Z'),
      durationMinutes: 30,
      timeZone: 'Europe/London',
      repeatCount: 3,
    };
    expect(startsSoon(london, at('2026-10-26T07:52:00Z'))).toEqual([]);
    expect(iso(startsSoon(london, at('2026-10-26T08:52:00Z')))).toEqual(['2026-10-26T09:00:00Z']);
  });

  test('an organiser far from UTC changes nothing about the instant of a one-off', () => {
    const tokyo = { ...oneOff('2026-12-23T23:30:00Z'), timeZone: 'Asia/Tokyo' };
    expect(iso(startsSoon(tokyo, at('2026-12-23T23:21:00Z')))).toEqual(['2026-12-23T23:30:00Z']);
  });
});

describe('naming each heads-up once', () => {
  test('one key for one meeting at one start; another start is another key', () => {
    const a = meetingSoonKey('m1', at('2026-12-23T14:00:00Z'));
    expect(a).toBe('meeting_soon:m1:2026-12-23T14:00:00.000Z');
    expect(meetingSoonKey('m1', at('2026-12-23T14:00:00Z'))).toBe(a);
    expect(meetingSoonKey('m1', at('2026-12-30T14:00:00Z'))).not.toBe(a);
    expect(meetingSoonKey('m2', at('2026-12-23T14:00:00Z'))).not.toBe(a);
  });
});

describe('a heads-up overtaken', () => {
  const meeting = {
    startsAt: at('2026-12-23T14:00:00Z'),
    durationMinutes: 30,
    timeZone: 'Europe/London',
    repeatCount: null as number | null,
    canceledAt: null as Date | null,
  };
  const told = '2026-12-23T14:00:00.000Z';

  test('still holds while the meeting still starts then', () => {
    expect(headsUpOvertaken(meeting, told)).toBe(null);
    // A longer meeting at the same start is the same occurrence.
    expect(headsUpOvertaken({ ...meeting, durationMinutes: 60 }, told)).toBe(null);
    // The third week of a repeat still starts then, a fortnight on.
    const weekly = { ...meeting, startsAt: at('2026-12-09T14:00:00Z'), repeatCount: 4 };
    expect(headsUpOvertaken(weekly, told)).toBe(null);
  });

  test('called off, or no longer starting then, it is overtaken', () => {
    expect(headsUpOvertaken({ ...meeting, canceledAt: at('2026-12-23T13:55:00Z') }, told)).toBe(
      'canceled',
    );
    expect(headsUpOvertaken({ ...meeting, startsAt: at('2026-12-23T15:00:00Z') }, told)).toBe(
      'moved',
    );
    const weekly = { ...meeting, startsAt: at('2026-12-09T14:00:00Z'), repeatCount: 2 };
    expect(headsUpOvertaken(weekly, told)).toBe('moved');
    expect(headsUpOvertaken(meeting, 'not a time')).toBe('moved');
  });
});

describe('away on the day', () => {
  test('the day it starts on, on their own clock, is one of their days off', () => {
    const start = at('2026-12-24T23:30:00Z');
    expect(awayAt(['2026-12-24'], start, 'UTC')).toBe(true);
    // Already the 25th in Tokyo.
    expect(awayAt(['2026-12-24'], start, 'Asia/Tokyo')).toBe(false);
    expect(awayAt(['2026-12-25'], start, 'Asia/Tokyo')).toBe(true);
    expect(awayAt([], start, 'UTC')).toBe(false);
  });
});

describe('how it reads', () => {
  const startsAt = '2026-12-23T14:00:00Z';
  const endsAt = '2026-12-23T14:30:00Z';
  const now = (iso: string) => Date.parse(iso);

  test('the minutes left as it is read, then on now, then ended', () => {
    expect(meetingSoonSaying(startsAt, endsAt, now('2026-12-23T13:50:00Z'))).toBe(
      'starts in 10 minutes',
    );
    expect(meetingSoonSaying(startsAt, endsAt, now('2026-12-23T13:55:30Z'))).toBe(
      'starts in 5 minutes',
    );
    expect(meetingSoonSaying(startsAt, endsAt, now('2026-12-23T13:59:30Z'))).toBe(
      'starts in 1 minute',
    );
    expect(meetingSoonSaying(startsAt, endsAt, now('2026-12-23T14:10:00Z'))).toBe('is on now');
    expect(meetingSoonSaying(startsAt, endsAt, now('2026-12-23T15:00:00Z'))).toBe('has ended');
    expect(meetingSoonSaying('not a time', endsAt, now('2026-12-23T13:50:00Z'))).toBe(
      'starts soon',
    );
  });

  test('called off or moved since, it says so instead of counting down', () => {
    const before = now('2026-12-23T13:55:00Z');
    expect(meetingSoonSaying(startsAt, endsAt, before, 'canceled')).toBe('was called off');
    expect(meetingSoonSaying(startsAt, endsAt, before, 'moved')).toBe('has moved');
  });

  const item = {
    kind: 'meeting_soon',
    workspaceId: 'w1',
    actorName: null,
    payload: { meetingId: 'm1', title: 'Design review', startsAt, endsAt },
  };

  test('the inbox names the meeting and says when, with nobody as the actor', () => {
    expect(describeNotification(item, '2026-12-23', now('2026-12-23T13:50:00Z'))).toEqual({
      actor: 'Design review',
      did: 'starts in 10 minutes',
      subject: null,
      body: undefined,
    });
    expect(
      describeNotification(
        { ...item, payload: { ...item.payload, title: undefined } },
        '2026-12-23',
        now('2026-12-23T13:50:00Z'),
      ).actor,
    ).toBe('A meeting');
  });

  test('it leads to the meeting on the meetings page', () => {
    expect(notificationHref(item)).toBe('/workspaces/w1/meetings#meeting-m1');
  });

  test('a mail line, should one ever be made, says it plainly', () => {
    expect(
      notificationLine({ kind: 'meeting_soon', actor: null, title: 'Design review', link: 'x' }),
    ).toBe('Design review was about to start');
  });

  test('it is never mailed: in the moment only', () => {
    expect(NOTIFICATION_KINDS).toContain('meeting_soon');
    expect(UNMAILED_KINDS.has('meeting_soon')).toBe(true);
    expect(UNMAILED_KINDS.has('meeting')).toBe(false);
  });

  test('a catch-up card says it is from the calendar', () => {
    expect(
      cardPlace({
        id: 'n1',
        kind: 'meeting_soon',
        workspaceId: 'w1',
        readAt: null,
        snoozedUntil: null,
        createdAt: '2026-12-23T13:50:00Z',
        issue: null,
        payload: { title: 'Design review' },
      }),
    ).toEqual({ area: 'Calendar', name: 'Design review' });
  });
});

describe('in Priority', () => {
  const TODAY = '2026-12-23';
  const entry = (id: string, kind: string, payload: Rankable['payload'] = {}): Rankable => ({
    id,
    kind,
    readAt: null,
    createdAt: '2026-12-23T09:00:00Z',
    snoozedUntil: null,
    payload,
    issue: null,
  });
  const soon = entry('s', 'meeting_soon', {
    startsAt: '2026-12-23T14:00:00Z',
    endsAt: '2026-12-23T14:30:00Z',
  });

  test('time-sensitive until the meeting ends, then news in Other', () => {
    expect(whyPriority(soon, TODAY, Date.parse('2026-12-23T13:50:00Z'))).toEqual({
      reason: 'starting',
      label: 'Starting soon',
      tone: 'now',
    });
    expect(whyPriority(soon, TODAY, Date.parse('2026-12-23T14:05:00Z'))?.label).toBe('On now');
    expect(whyPriority(soon, TODAY, Date.parse('2026-12-23T14:30:00Z'))).toBe(null);
  });

  test('ranked first, before anything overdue', () => {
    const overdue = entry('o', 'issue_due', { dueOn: '2026-12-20' });
    const mention = entry('m', 'mention');
    const ranked = rankPriority(
      [mention, overdue, soon],
      TODAY,
      Date.parse('2026-12-23T13:52:00Z'),
    );
    expect(ranked.map((item) => item.id)).toEqual(['s', 'o', 'm']);
    // Once it is over it leaves Priority, and the rest keep their order.
    const later = rankPriority([mention, overdue, soon], TODAY, Date.parse('2026-12-23T16:00:00Z'));
    expect(later.map((item) => item.id)).toEqual(['o', 'm']);
  });

  test('the glance above the list leads with it, as soon or on now', () => {
    const overdue = entry('o', 'issue_due', { dueOn: '2026-12-20' });
    const other = entry('t', 'meeting_soon', {
      startsAt: '2026-12-23T14:05:00Z',
      endsAt: '2026-12-23T15:00:00Z',
    });
    expect(priorityGlance([overdue, soon], TODAY, Date.parse('2026-12-23T13:52:00Z'))).toBe(
      '1 meeting starting soon, 1 overdue',
    );
    expect(priorityGlance([soon, other], TODAY, Date.parse('2026-12-23T13:55:00Z'))).toBe(
      '2 meetings starting soon',
    );
    expect(priorityGlance([soon, other], TODAY, Date.parse('2026-12-23T14:02:00Z'))).toBe(
      '1 meeting on now, 1 meeting starting soon',
    );
    expect(priorityGlance([soon], TODAY, Date.parse('2026-12-23T16:00:00Z'))).toBe(null);
  });

  test('the glance reads in Spanish with Spanish chosen', () => {
    expect(priorityGlance([soon], TODAY, Date.parse('2026-12-23T13:55:00Z'), 'es')).toBe(
      '1 reunión a punto de empezar',
    );
  });

  test('called off or moved since, it leaves Priority and the glance', () => {
    const now = Date.parse('2026-12-23T13:55:00Z');
    for (const overtaken of ['canceled', 'moved'] as const) {
      const gone = { ...soon, payload: { ...soon.payload, overtaken } };
      expect(whyPriority(gone, TODAY, now)).toBe(null);
      expect(priorityGlance([gone], TODAY, now)).toBe(null);
    }
  });

  test('an entry with no start says nothing in Priority', () => {
    expect(whyPriority(entry('x', 'meeting_soon'), TODAY, Date.parse('2026-12-23T13:50:00Z'))).toBe(
      null,
    );
  });
});
