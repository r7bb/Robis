import { describe, expect, test } from 'bun:test';
import {
  CONSENT_MOTION_GONE,
  consentMotionText,
  draftMinutes,
  type MinutesRecord,
} from '@robis/shared';
import { consentGroups } from '@robis/web/features/meetings/agenda/agenda-model.ts';
import type { AgendaItem } from '@robis/web/features/meetings/agenda/use-agenda.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * A consent agenda without a database: the words of the motion that
 * adopts it, in English and Spanish, how the agenda groups its items, how
 * drafted minutes mark them and the ones taken out for discussion, and
 * how the trail names a take-out.
 */

describe('the motion to adopt the consent agenda', () => {
  test.each([
    ['en', 'That the consent agenda be adopted: 1. Minutes of 12 January; 2. Treasurer’s report.'],
    [
      'es',
      'Que se aprueben los asuntos de trámite: 1. Minutes of 12 January; 2. Treasurer’s report.',
    ],
  ] as const)('lists the items in order, in the mover’s language (%s)', (locale, words) => {
    expect(consentMotionText(['Minutes of 12 January', 'Treasurer’s report'], locale)).toBe(words);
  });

  test('puts each title on one line, without its own closing stop', () => {
    expect(consentMotionText(['  Appoint the\nauditor. ', 'Reports;'], 'en')).toBe(
      'That the consent agenda be adopted: 1. Appoint the auditor; 2. Reports.',
    );
  });

  test('one item is still numbered', () => {
    expect(consentMotionText(['Apologies'], 'en')).toBe(
      'That the consent agenda be adopted: 1. Apologies.',
    );
  });

  test('a failed or withdrawn motion no longer stands; any other does', () => {
    expect([...CONSENT_MOTION_GONE].sort()).toEqual(['failed', 'withdrawn']);
  });
});

const record = (agendaItems: MinutesRecord['agendaItems']): MinutesRecord => ({
  title: 'Board, 14 January',
  startsAt: '2027-01-14T18:00:00.000Z',
  timeZone: 'Europe/London',
  agenda: null,
  agendaItems,
  notes: '',
  present: ['Ana Ruiz'],
  apologies: [],
  absent: [],
  quorum: { votingSeats: 3, present: 1, needed: 2, met: false },
  motions: [],
  decisions: [],
  resolutions: [],
});

describe('consent items in drafted minutes', () => {
  const items: MinutesRecord['agendaItems'] = [
    {
      title: 'Minutes of December',
      purpose: 'decision',
      minutes: 2,
      presenter: null,
      consent: 'listed',
    },
    {
      title: 'Treasurer’s report',
      purpose: 'information',
      minutes: null,
      presenter: 'Ben Ito',
      consent: 'pulled',
    },
    { title: 'Budget', purpose: 'decision', minutes: 20, presenter: null, consent: null },
  ];

  test('say they were on the consent agenda, and which were taken out, in English', () => {
    expect(draftMinutes(record(items), 'en')).toContain(
      '## Agenda\n\n1. Minutes of December (For decision, consent agenda, 2 minutes)\n2. Treasurer’s report (For information, consent agenda, taken out for discussion, presented by Ben Ito)\n3. Budget (For decision, 20 minutes)\n\n',
    );
  });

  test('in Spanish for a drafter who reads Spanish', () => {
    expect(draftMinutes(record(items), 'es')).toContain(
      '## Orden del día\n\n1. Minutes of December (Para decidir, asunto de trámite, 2 minutos)\n2. Treasurer’s report (Para informar, asunto de trámite, retirado para debate, lo presenta Ben Ito)\n3. Budget (Para decidir, 20 minutos)\n\n',
    );
  });
});

const item = (title: string, consent: boolean, pulled = false): AgendaItem => ({
  id: title,
  position: 0,
  title,
  purpose: 'decision',
  minutes: null,
  presenter: null,
  document: null,
  notes: null,
  closed: false,
  startsAt: '2030-01-14T10:00:00.000Z',
  startedAt: null,
  endedAt: null,
  consent,
  pulled: pulled ? { by: null, at: '2030-01-14T09:00:00.000Z' } : null,
  paperDue: null,
  ownPaper: false,
});

describe('the agenda as read', () => {
  test('groups the consent items still on it first, each keeping its number; one taken out joins the rest', () => {
    const groups = consentGroups([
      item('Welcome', false),
      item('Minutes', true),
      item('Reports', true, true),
      item('Auditor', true),
    ]);
    const named = (list: typeof groups.consent) => list.map((one) => [one.number, one.item.title]);
    expect(named(groups.consent)).toEqual([
      [2, 'Minutes'],
      [4, 'Auditor'],
    ]);
    expect(named(groups.rest)).toEqual([
      [1, 'Welcome'],
      [3, 'Reports'],
    ]);
  });

  test('the trail names a take-out and the meeting, in English and Spanish', () => {
    expect(describeEvent('meeting.agenda_pulled', { title: 'AGM', item: 'Reports' })).toBe(
      'took an item off the consent agenda of AGM',
    );
    expect(describeEvent('meeting.agenda_pulled', { title: 'AGM' }, 'es')).toBe(
      'retiró un asunto de trámite del orden del día de AGM',
    );
  });
});
