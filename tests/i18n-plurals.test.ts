import { describe, expect, test } from 'bun:test';
import { addedLine } from '@robis/web/features/cycles/cycle-days.ts';
import type { Locale } from '@robis/web/lib/i18n/locales.ts';
import { type PluralKey, translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { priorityGlance, type Rankable } from '@robis/web/lib/priority-inbox.ts';

/**
 * A count agrees with its words in both languages: one of a kind in the
 * singular, two or more in the plural. Spanish needs it where English
 * reads the same either way ("1 vencida", "2 vencidas"); English needs it
 * where a noun follows ("1 of 1 sub-issue done").
 */

const TODAY = '2026-12-14';

let made = 0;
function entry(kind: string, extra: Partial<Rankable> = {}): Rankable {
  made++;
  return {
    id: `p${made}`,
    kind,
    readAt: null,
    createdAt: '2026-12-14T12:00:00Z',
    snoozedUntil: null,
    payload: {},
    issue: null,
    ...extra,
  };
}

const open = (blocking = 0) => ({ open: true, blocking, priority: 'NONE' });
const overdue = () => entry('issue_due', { payload: { dueOn: '2026-12-10' }, issue: open() });
const dueToday = () => entry('issue_due', { payload: { dueOn: TODAY }, issue: open() });
const blocking = () => entry('assignment', { issue: open(1) });

describe('the glance above the Priority list', () => {
  test('one of each reads in the singular', () => {
    const items = [overdue(), dueToday(), blocking()];
    expect(priorityGlance(items, TODAY, Date.now(), 'es')).toBe(
      '1 vencida, 1 vence hoy, 1 frena a otros',
    );
    expect(priorityGlance(items, TODAY)).toBe('1 overdue, 1 due today, 1 holding others up');
  });

  test('two of each read in the plural', () => {
    const items = [overdue(), overdue(), dueToday(), dueToday(), blocking(), blocking()];
    expect(priorityGlance(items, TODAY, Date.now(), 'es')).toBe(
      '2 vencidas, 2 vencen hoy, 2 frenan a otros',
    );
    expect(priorityGlance(items, TODAY)).toBe('2 overdue, 2 due today, 2 holding others up');
  });
});

describe('work added mid-cycle', () => {
  test('one, then two', () => {
    expect(addedLine(1, 'es')).toBe(' · 1 añadida a mitad de ciclo');
    expect(addedLine(2, 'es')).toBe(' · 2 añadidas a mitad de ciclo');
    expect(addedLine(1)).toBe(' · 1 added mid-cycle');
    expect(addedLine(2)).toBe(' · 2 added mid-cycle');
  });
});

/** The words a screen picks, at one and at two, in Spanish then English. */
type Case = {
  key: PluralKey;
  vars?: (count: number) => Record<string, number>;
  es: readonly [string, string];
  en: readonly [string, string];
};

const of = (count: number) => ({ done: 1, total: count });

const CASES: readonly Case[] = [
  { key: 'spaces.helpfulCount', es: ['1 útil', '2 útiles'], en: ['1 helpful', '2 helpful'] },
  { key: 'home.openCount', es: ['1 abierta', '2 abiertas'], en: ['1 open', '2 open'] },
  {
    key: 'home.dueSoonest',
    vars: (count) => ({ shown: 7, more: count }),
    es: [
      'Las 7 que vencen antes; hay 1 más en tus tableros.',
      'Las 7 que vencen antes; hay 2 más en tus tableros.',
    ],
    en: [
      'The 7 due soonest; 1 more is on your boards.',
      'The 7 due soonest; 2 more are on your boards.',
    ],
  },
  {
    key: 'away.tryAgain',
    es: [
      '1 no se movió; vuelve a intentarlo en un momento.',
      '2 no se movieron; vuelve a intentarlo en un momento.',
    ],
    en: ['1 did not move; try again in a moment.', '2 did not move; try again in a moment.'],
  },
  { key: 'meetings.toGo', es: ['Queda 1', 'Quedan 2'], en: ['1 to go', '2 to go'] },
  { key: 'chat.box.left', es: ['queda 1', 'quedan 2'], en: ['1 left', '2 left'] },
  {
    key: 'board.showing',
    vars: (count) => ({ shown: 1, total: count }),
    es: ['Se muestra 1 de 1 tarea.', 'Se muestran 1 de 2 tareas.'],
    en: ['Showing 1 of 1 issue.', 'Showing 1 of 2 issues.'],
  },
  {
    key: 'board.subIssuesDone',
    vars: of,
    es: ['1 de 1 subtarea hecha', '1 de 2 subtareas hechas'],
    en: ['1 of 1 sub-issue done', '1 of 2 sub-issues done'],
  },
  {
    key: 'board.checklistDone',
    vars: of,
    es: ['1 de 1 punto de la lista hecho', '1 de 2 puntos de la lista hechos'],
    en: ['1 of 1 checklist item done', '1 of 2 checklist items done'],
  },
  {
    key: 'bulk.selected',
    es: ['1 seleccionada', '2 seleccionadas'],
    en: ['1 selected', '2 selected'],
  },
  { key: 'table.hidden', es: ['1 oculta', '2 ocultas'], en: ['1 hidden', '2 hidden'] },
  {
    key: 'cycle.doneOf',
    vars: of,
    es: ['1 de 1 hecha', '1 de 2 hechas'],
    en: ['1 of 1 done', '1 of 2 done'],
  },
  {
    key: 'issue.checklistDone',
    vars: of,
    es: ['1 de 1 hecho', '1 de 2 hechos'],
    en: ['1 of 1 done', '1 of 2 done'],
  },
  {
    key: 'issue.subDone',
    vars: of,
    es: ['1 de 1 hecha', '1 de 2 hechas'],
    en: ['1 of 1 done', '1 of 2 done'],
  },
  {
    key: 'issue.madeFromList',
    es: [
      'Se creó 1 desde la lista de la descripción.',
      'Se crearon 2 desde la lista de la descripción.',
    ],
    en: ['Made 1 from the description’s list.', 'Made 2 from the description’s list.'],
  },
  {
    key: 'meeting.going',
    vars: () => ({ total: 3 }),
    es: ['1 de 3 asiste', '2 de 3 asisten'],
    en: ['1 of 3 going', '2 of 3 going'],
  },
];

const say = (locale: Locale, { key, vars }: Case, count: number) =>
  translatePlural(locale, key, count, vars?.(count));

describe('counts on screens agree with one or many', () => {
  for (const each of CASES) {
    test(each.key, () => {
      expect([say('es', each, 1), say('es', each, 2)]).toEqual([...each.es]);
      expect([say('en', each, 1), say('en', each, 2)]).toEqual([...each.en]);
    });
  }
});
