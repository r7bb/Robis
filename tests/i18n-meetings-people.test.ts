import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { importSummary } from '@robis/web/features/meetings/import-summary.ts';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { localTimeLine } from '@robis/web/lib/local-time.ts';
import { roleLabel } from '@robis/web/lib/role-label.ts';

/**
 * The Meetings page, People and days off (C9) in the reader's language:
 * the helpers that build their sentences take the language, English word
 * for word unless told, and Spanish when asked.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

const made = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    title: `M${i}`,
    invited: 0,
  }));

describe('what an .ics import says it did', () => {
  const skipped = [
    { title: 'All day', reason: 'an all-day event' },
    { title: null, reason: 'more than 50 events in one file' },
    { title: 'Off', reason: 'it was cancelled' },
    { title: 'Mars', reason: 'a time zone this server does not know' },
  ];

  test('in Spanish, counted by its own plural rules', () => {
    expect(
      importSummary({ found: 1, created: made(1), skipped: [], attendeesLeftOff: false }, 'es'),
    ).toBe('Se importó 1 reunión.');
    expect(
      importSummary({ found: 2, created: made(2), skipped: [], attendeesLeftOff: true }, 'es'),
    ).toBe(
      'Se importaron 2 reuniones. No se añadieron las personas del archivo: solo un administrador puede asociar direcciones a personas.',
    );
  });

  test('what was left out keeps the server’s reasons, in Spanish words around them', () => {
    expect(importSummary({ found: 4, created: [], skipped, attendeesLeftOff: false }, 'es')).toBe(
      'No se importó nada. Sin importar: All day (an all-day event); more than 50 events in one file; Off (it was cancelled) y 1 más.',
    );
    expect(
      importSummary(
        { found: 1, created: [], skipped: skipped.slice(0, 1), attendeesLeftOff: false },
        'es',
      ),
    ).toBe('No se importó nada. Sin importar: All day (an all-day event).');
  });
});

describe('roles', () => {
  test('English as before, Spanish by name, an unknown one written out', () => {
    expect(roleLabel('OWNER')).toBe('Owner');
    expect(roleLabel('GUEST', 'en')).toBe('Guest');
    expect(roleLabel('OWNER', 'es')).toBe('Propietario');
    expect(roleLabel('ADMIN', 'es')).toBe('Administrador');
    expect(roleLabel('MEMBER', 'es')).toBe('Miembro');
    expect(roleLabel('GUEST', 'es')).toBe('Invitado');
    expect(roleLabel('BILLING_VIEWER', 'es')).toBe('Billing viewer');
  });
});

describe('a teammate’s local time', () => {
  const NOW = new Date('2026-12-26T23:30:00Z');

  test('on the same day', () => {
    expect(localTimeLine('Europe/London', NOW, 'Europe/London')).toBe('23:30 for them');
    expect(localTimeLine('Europe/London', NOW, 'Europe/London', 'es')).toBe('23:30 en su zona');
  });

  test('a day ahead or behind', () => {
    expect(localTimeLine('Asia/Tokyo', NOW, 'Europe/London')).toBe('08:30 tomorrow for them');
    expect(localTimeLine('Asia/Tokyo', NOW, 'Europe/London', 'es')).toBe(
      'mañana, 08:30 en su zona',
    );
    expect(localTimeLine('Europe/London', NOW, 'Asia/Tokyo', 'es')).toBe('ayer, 23:30 en su zona');
  });
});

describe('the empty Meetings and People lists', () => {
  test('say in English what they always said', () => {
    expect(en['meeting.empty']).toBe(EMPTY_VIEWS.meetings.title);
    expect(en['meeting.emptyBody']).toBe(EMPTY_VIEWS.meetings.body);
    expect(en['people.alone']).toBe(EMPTY_VIEWS.members.title);
    expect(en['people.aloneBody']).toBe(EMPTY_VIEWS.members.body);
    expect(en['people.inviteSomeone']).toBe(EMPTY_VIEWS.members.action?.label ?? '');
  });

  test('Invite someone finds the invite field by what it is, not by its words', () => {
    const action = EMPTY_VIEWS.members.action;
    expect(action && 'focus' in action ? action.focus : null).toBe('input[data-invite-field]');
    expect(read('components/member-list.tsx')).toContain('data-invite-field');
  });
});

describe('the words on these screens', () => {
  test('come from the message files', () => {
    expect(read('features/meetings/meetings-panel.tsx')).toContain("t('meeting.schedule')");
    expect(read('features/meetings/schedule-dialog.tsx')).toContain("t('meeting.scheduleButton')");
    expect(read('features/work-days/days-off-field.tsx')).toContain("t('daysOff.dayToAdd')");
    expect(read('features/work-days/resolve-targets.tsx')).toContain('spanWords(hours, locale)');
    expect(read('features/insights/workload-view.tsx')).toContain("t('workload.title')");
    expect(read('features/account/calendar-feed.tsx')).toContain("t('calFeed.make')");
  });

  test('Spanish keeps the visible Withdraw inside its fuller name', () => {
    expect(es['people.withdrawLabel'].startsWith(es['people.withdraw'])).toBe(true);
    expect(en['people.withdrawLabel'].startsWith(en['people.withdraw'])).toBe(true);
  });
});
