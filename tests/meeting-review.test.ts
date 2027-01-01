import { describe, expect, test } from 'bun:test';
import { SURVEY_TITLE_MAX } from '@robis/shared';
import {
  howItWentStart,
  meetingReviewValues,
  reviewPeople,
  reviewTitle,
} from '@robis/web/features/meetings/meeting-review-model.ts';
import {
  blankValues,
  MEETING_REVIEW,
  startValues,
} from '@robis/web/features/surveys/survey-model.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * Ask how it went without a browser: who is offered it, the meeting
 * review template, the title cut to the limit, who is asked (never a
 * guest or an agent), the closing day a week on, and the words in English
 * and Spanish.
 */

const DASHES = new RegExp(`[${String.fromCodePoint(0x2013, 0x2014)}]`);
const sayIn = (locale: 'en' | 'es') => (key: Parameters<typeof translate>[1], vars?: object) =>
  translate(locale, key, vars as Parameters<typeof translate>[2]);
const say = sayIn('en');

const NOW = new Date(2026, 11, 31, 15, 0);
const STARTED = '2026-12-31T09:00:00.000Z';
const LATER = '2027-01-07T09:00:00.000Z';

const once = (startsAt: string, canceledAt: string | null = null) => ({
  startsAt,
  durationMinutes: 60,
  timeZone: 'Europe/London',
  repeatCount: null,
  canceledAt,
});

describe('who is offered Ask how it went', () => {
  test.each([
    ['OWNER', STARTED, null, STARTED],
    ['ADMIN', STARTED, null, STARTED],
    ['MEMBER', STARTED, null, null],
    ['GUEST', STARTED, null, null],
    ['OWNER', LATER, null, null],
    ['ADMIN', STARTED, '2026-12-30T10:00:00.000Z', null],
  ] as const)('%s, starting %s, called off %p: %p', (role, startsAt, canceledAt, asked) => {
    expect(howItWentStart(once(startsAt, canceledAt), role, NOW)).toBe(asked);
  });

  test('from the moment it starts', () => {
    const meeting = once(NOW.toISOString());
    expect(howItWentStart(meeting, 'OWNER', NOW)).toBe(NOW.toISOString());
    expect(howItWentStart(meeting, 'OWNER', new Date(NOW.getTime() - 1))).toBeNull();
  });

  test('a weekly meeting asks about the latest week begun, though its card shows the next', () => {
    const weekly = { ...once('2026-12-10T09:00:00.000Z'), repeatCount: 6 };
    expect(howItWentStart(weekly, 'OWNER', NOW)).toBe('2026-12-31T09:00:00.000Z');
    const beforeItRan = new Date('2026-12-31T08:00:00.000Z');
    expect(howItWentStart(weekly, 'OWNER', beforeItRan)).toBe('2026-12-24T09:00:00.000Z');
    const afterTheLast = new Date('2027-03-01T09:00:00.000Z');
    expect(howItWentStart(weekly, 'OWNER', afterTheLast)).toBe('2027-01-14T09:00:00.000Z');
  });
});

describe('the meeting review', () => {
  test('has four statements to rate, all required, then one optional written question', () => {
    const kinds = MEETING_REVIEW.questions.map((q) => `${q.kind}:${q.required}`);
    expect(kinds).toEqual([...Array(4).fill('rating:true'), 'text:false']);
    expect(MEETING_REVIEW.questions.map((q) => translate('en', q.prompt))).toEqual([
      'The papers came in time to read them.',
      'We kept to time.',
      'Everyone who wanted to speak could.',
      'We left with clear decisions and actions.',
      'One thing to change next time.',
    ]);
  });

  test.each(['en', 'es'] as const)(
    'reads in %s, briefly, with no dashes or straight apostrophes',
    (locale) => {
      const keys = [
        MEETING_REVIEW.title,
        MEETING_REVIEW.intro,
        ...MEETING_REVIEW.questions.map((q) => q.prompt),
        'surveys.form.review',
        'surveys.form.reviewHelp',
        'surveys.review.titleFor',
        'surveys.review.introFor',
        'meeting.askHowItWent',
        'meeting.askHowItWentFor',
      ] as const;
      for (const key of keys) {
        const text = translate(locale, key);
        expect(text).not.toBe(key);
        expect(text.length).toBeLessThanOrEqual(300);
        expect(text).not.toMatch(DASHES);
        expect(text).not.toContain("'");
      }
      expect(translate('es', MEETING_REVIEW.questions[0]!.prompt)).not.toBe(
        translate('en', MEETING_REVIEW.questions[0]!.prompt),
      );
    },
  );

  test('the button’s full name begins with its words', () => {
    for (const locale of ['en', 'es'] as const) {
      const full = translate(locale, 'meeting.askHowItWentFor', { title: 'Board' });
      expect(full.startsWith(translate(locale, 'meeting.askHowItWent'))).toBe(true);
    }
  });

  test('is a start of its own on the form, keeping who is asked and the closing day', () => {
    const start = { ...blankValues('2027-01-31'), audience: 'voting_seats' as const };
    const filled = startValues('review', start, say);
    expect(filled.title).toBe('Meeting review');
    expect(filled.intro).toBe(
      'A few questions about our last meeting, so the next one goes better.',
    );
    expect(filled.audience).toBe('voting_seats');
    expect(filled.closesOn).toBe('2027-01-31');
    expect(filled.questions).toHaveLength(5);
    expect(startValues('board', start, say).questions).toHaveLength(10);
    expect(startValues('blank', filled, say).title).toBe('');
  });

  test('picked again after a meeting’s own, it brings back that meeting’s title and introduction', () => {
    const own = { title: 'How did Board go?', intro: 'About the meeting on 30 Dec 2026.' };
    const back = startValues('review', blankValues('2027-01-31'), say, own);
    expect(back.title).toBe(own.title);
    expect(back.intro).toBe(own.intro);
    expect(startValues('board', blankValues('2027-01-31'), say, own).title).toBe(
      'Board self-evaluation',
    );
  });
});

describe('the title', () => {
  test('names the meeting in the reader’s language', () => {
    expect(reviewTitle('Board meeting', say)).toBe('How did Board meeting go?');
    expect(reviewTitle('Junta', sayIn('es'))).toBe('¿Qué tal fue Junta?');
  });

  test.each(['en', 'es'] as const)('a long title in %s is cut to the limit', (locale) => {
    const title = reviewTitle('A'.repeat(300), sayIn(locale));
    expect(title.length).toBeLessThanOrEqual(SURVEY_TITLE_MAX);
    expect(title).toContain('A…');
  });

  test('never cuts a character in half', () => {
    const title = reviewTitle('😀'.repeat(150), say);
    expect(title.length).toBeLessThanOrEqual(SURVEY_TITLE_MAX);
    expect(title).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

const MEMBERS = [
  { userId: 'owner', role: 'OWNER', kind: 'human' },
  { userId: 'admin', role: 'ADMIN', kind: 'human' },
  { userId: 'member', role: 'MEMBER', kind: 'human' },
  { userId: 'guest', role: 'GUEST', kind: 'human' },
  { userId: 'agent', role: 'MEMBER', kind: 'agent' },
] as const;

const attending = (...ids: string[]) => ids.map((userId) => ({ userId }));

describe('who is asked', () => {
  test('attendees who are owners, admins or members now; never a guest, an agent or someone gone', () => {
    expect(
      reviewPeople(attending('owner', 'admin', 'member', 'guest', 'agent', 'gone'), MEMBERS),
    ).toEqual(['owner', 'admin', 'member']);
  });

  test('each once', () => {
    expect(reviewPeople(attending('member', 'member'), MEMBERS)).toEqual(['member']);
  });

  test('the attendees, chosen by name', () => {
    const values = meetingReviewValues(
      {
        meeting: { title: 'Board', attendees: attending('member', 'guest') },
        members: MEMBERS,
        day: '30 Dec 2026',
        now: NOW,
      },
      say,
    );
    expect(values.audience).toBe('chosen');
    expect([...values.chosen]).toEqual(['member']);
  });

  test('every member when no attendee can be asked', () => {
    const values = meetingReviewValues(
      {
        meeting: { title: 'Board', attendees: attending('guest', 'agent') },
        members: MEMBERS,
        day: '30 Dec 2026',
        now: NOW,
      },
      say,
    );
    expect(values.audience).toBe('everyone');
    expect(values.chosen.size).toBe(0);
  });
});

describe('the form a meeting starts', () => {
  const input = {
    meeting: { title: 'Board meeting', attendees: attending('owner', 'member') },
    members: MEMBERS,
    day: '30 Dec 2026',
    now: NOW,
  };

  test('in English: titled, introduced with the day, the review questions, a week to answer', () => {
    const values = meetingReviewValues(input, say);
    expect(values.title).toBe('How did Board meeting go?');
    expect(values.intro).toBe(
      'A few questions about the meeting on 30 Dec 2026, so the next one goes better.',
    );
    expect(values.questions.map((q) => q.prompt)).toEqual(
      MEETING_REVIEW.questions.map((q) => translate('en', q.prompt)),
    );
    expect(values.closesOn).toBe('2027-01-07');
  });

  test('in Spanish', () => {
    const values = meetingReviewValues({ ...input, day: '30 dic 2026' }, sayIn('es'));
    expect(values.title).toBe('¿Qué tal fue Board meeting?');
    expect(values.intro).toBe(
      'Unas preguntas sobre la reunión del 30 dic 2026, para que la próxima vaya mejor.',
    );
    expect(values.questions[1]!.prompt).toBe('Respetamos el horario.');
    expect(values.questions[4]!.required).toBe(false);
  });

  test('the last day is a week on, across a month end', () => {
    const values = meetingReviewValues({ ...input, now: new Date(2027, 1, 25, 9, 0) }, say);
    expect(values.closesOn).toBe('2027-03-04');
  });
});
