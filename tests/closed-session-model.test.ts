import { describe, expect, test } from 'bun:test';
import {
  closedAgendaRefusal,
  draftMinutes,
  type MinutesRecord,
  readsClosedSession,
  shownAgendaItem,
} from '@robis/shared';
import {
  blankDraft,
  closedOffered,
  draftsToBody,
  withFields,
} from '@robis/web/features/meetings/agenda/agenda-model.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

/**
 * Closed session agenda items without a database: who reads them in
 * full, what everyone else is given, when a save is refused, how drafted
 * minutes count them without naming them, how the editor keeps an item
 * off the consent agenda, and the words.
 */

describe('who reads a closed session item in full', () => {
  test.each([
    ['OWNER', false, true],
    ['ADMIN', false, true],
    ['MEMBER', false, true],
    ['GUEST', false, false],
    ['MEMBER', true, false],
    ['GUEST', true, false],
  ] as const)('%s (agent %p) reads it: %p', (role, agent, reads) => {
    expect(readsClosedSession({ role, agent })).toBe(reads);
  });
});

const ITEM = {
  id: 'i1',
  title: 'Chief executive’s pay',
  notes: 'Advice from the lawyers',
  presenter: { id: 'u1', name: 'Ana' },
  document: { id: 'd1', title: 'Pay review' },
  purpose: 'decision' as const,
  minutes: 20,
  startsAt: '2030-01-14T10:00:00.000Z',
  closed: true,
};

describe('what a reader is given', () => {
  test('a reader of closed items gets it in full', () => {
    expect(shownAgendaItem(ITEM, true)).toEqual(ITEM);
  });

  test('anyone else gets no title, notes, presenter or document, and keeps the rest', () => {
    expect(shownAgendaItem(ITEM, false)).toEqual({
      ...ITEM,
      title: null,
      notes: null,
      presenter: null,
      document: null,
    });
  });

  test('an open item is the same for everyone', () => {
    const open = { ...ITEM, closed: false };
    expect(shownAgendaItem(open, false)).toEqual(open);
  });
});

describe('when a save with closed items is refused', () => {
  const one = (closed: boolean, consent: boolean, wasClosed = false) => ({
    closed,
    consent,
    wasClosed,
  });

  test('a closed item is never also a consent item, whatever the mode', () => {
    expect(closedAgendaRefusal([one(true, true)], true)).toBe('closed_not_consent');
    expect(closedAgendaRefusal([one(true, true, true)], false)).toBe('closed_not_consent');
  });

  test('only organization mode marks an item closed; one already closed may stay', () => {
    expect(closedAgendaRefusal([one(true, false)], false)).toBe('closed_needs_organization');
    expect(closedAgendaRefusal([one(true, false, true)], false)).toBeNull();
    expect(closedAgendaRefusal([one(true, false), one(false, true)], true)).toBeNull();
    expect(closedAgendaRefusal([one(false, false)], false)).toBeNull();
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

const AGENDA: MinutesRecord['agendaItems'] = [
  { title: 'Welcome', purpose: 'information', minutes: 5, presenter: null },
  {
    title: 'Chief executive’s pay',
    purpose: 'decision',
    minutes: 20,
    presenter: 'Ben Ito',
    closed: true,
  },
  { title: 'Budget', purpose: 'decision', minutes: null, presenter: null, closed: false },
  { title: 'Lease talks', purpose: 'discussion', minutes: null, presenter: null, closed: true },
];

describe('closed items in drafted minutes', () => {
  test('are counted in their own part after the agenda and never named, in English', () => {
    const text = draftMinutes(record(AGENDA), 'en');
    expect(text).toContain(
      '## Agenda\n\n1. Welcome (For information, 5 minutes)\n2. Budget (For decision)\n\n## Closed session\n\n2 items were discussed in closed session.\n\n## Notes and reports',
    );
    expect(text).not.toContain('Chief executive’s pay');
    expect(text).not.toContain('Lease talks');
    expect(text).not.toContain('Ben Ito');
    expect(draftMinutes(record(AGENDA.slice(0, 2)), 'en')).toContain(
      '\n\n1 item was discussed in closed session.\n\n',
    );
  });

  test('in Spanish for a drafter who reads Spanish, one and many', () => {
    const text = draftMinutes(record(AGENDA), 'es');
    expect(text).toContain(
      '## Sesión a puerta cerrada\n\nSe trataron 2 puntos en sesión a puerta cerrada.\n\n## Notas e informes',
    );
    expect(text).not.toContain('Lease talks');
    expect(draftMinutes(record(AGENDA.slice(0, 2)), 'es')).toContain(
      'Se trató 1 punto en sesión a puerta cerrada.',
    );
  });

  test('say nothing of a closed session when no item was closed', () => {
    const text = draftMinutes(record([AGENDA[0]!, AGENDA[2]!]), 'en');
    expect(text).not.toContain('Closed session');
    expect(text).toContain('## Agenda\n\n1. Welcome (For information, 5 minutes)\n2. Budget');
  });

  test('an agenda of closed items only says so, and counts them', () => {
    const text = draftMinutes(record([AGENDA[1]!, AGENDA[3]!]), 'en');
    expect(text).toContain(
      '## Agenda\n\nEvery item was taken in closed session.\n\n## Closed session\n\n2 items were discussed in closed session.',
    );
    expect(text).not.toContain('Lease talks');
  });
});

describe('the editor', () => {
  const draft = { ...blankDraft('k'), title: 'Pay' };

  test('turning Closed session on takes the item off the consent agenda, and back', () => {
    const consent = withFields(draft, { consent: true });
    const closed = withFields(consent, { closed: true });
    expect(closed).toMatchObject({ closed: true, consent: false });
    expect(withFields(closed, { consent: true })).toMatchObject({ closed: false, consent: true });
    expect(withFields(closed, { title: 'Pay review' })).toMatchObject({ closed: true });
  });

  test('offers Closed session in organization mode, or for an item already closed', () => {
    expect(closedOffered(draft, true)).toBe(true);
    expect(closedOffered(draft, false)).toBe(false);
    expect(closedOffered({ ...draft, closed: true }, false)).toBe(true);
  });

  test('sends the flag with the item', () => {
    expect(draftsToBody([{ ...draft, closed: true }])[0]).toMatchObject({
      title: 'Pay',
      closed: true,
      consent: false,
    });
  });
});

describe('the words', () => {
  test.each([
    ['en', 'Closed session', 'Closed session item'],
    ['es', 'A puerta cerrada', 'Asunto a puerta cerrada'],
  ] as const)('mark and placeholder in %s', (locale, mark, item) => {
    expect(translate(locale, 'meetingAgenda.closed.mark')).toBe(mark);
    expect(translate(locale, 'meetingAgenda.closed.item')).toBe(item);
    expect(translate(locale, 'meetingAgenda.closed.hint')).not.toBe('');
  });

  test('the help says who sees what', () => {
    expect(translate('en', 'meetingAgenda.closed.hint')).toBe(
      'Only members and up see its title and notes. Guests see that a closed item is on the agenda. A linked document stays as open as it is, so keep it on a private board.',
    );
  });
});
