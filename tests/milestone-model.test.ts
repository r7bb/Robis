import { describe, expect, test } from 'bun:test';
import {
  boardFilterSchema,
  contracts,
  doneShare,
  isOverdue,
  MILESTONE_NAME_MAX,
  NO_MILESTONE,
  type ServerEvent,
  updateIssueSchema,
} from '@robis/shared';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import {
  dayStanding,
  dayWords,
  type MilestoneFacts,
  milestoneName,
  movedOrder,
  nextMilestone,
  openLine,
  progressLine,
} from '@robis/web/features/milestones/milestone-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { filterFromParams, filterToQuery, matchesFilter } from '@robis/web/lib/board-filter.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';
import { concernsBoard, concernsIssue, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Milestones without a database: how far along one is and what its day
 * says, in English and Spanish; which one the board's line shows; moving
 * one in the order; the contracts' checks; the board's filter; what a
 * change to one makes stale; and its lines in the activity and history.
 */

const TODAY = '2026-12-26';
const ID = '6f0c3c4e-8f1a-4d4b-9c1e-2a7b5d3e9f10';
const OTHER = '7a1d2b3c-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

/** A calendar day, said the same way whatever the machine's language. */
const sayDay = (day: string) => `[${day}]`;

function milestone(extra: Partial<MilestoneFacts> = {}): MilestoneFacts {
  return { id: ID, name: 'Beta', targetOn: null, total: 5, done: 3, ...extra };
}

describe('how far along a milestone is', () => {
  test('done of all as a whole percentage, never 100 until all are done', () => {
    expect(doneShare({ total: 0, done: 0 })).toBe(0);
    expect(doneShare({ total: 5, done: 3 })).toBe(60);
    expect(doneShare({ total: 200, done: 199 })).toBe(99);
    expect(doneShare({ total: 3, done: 3 })).toBe(100);
  });

  test('said in words with its count, in both languages', () => {
    expect(progressLine(milestone())).toBe('3 of 5 done');
    expect(progressLine(milestone({ total: 1, done: 0 }))).toBe('0 of 1 done');
    expect(progressLine(milestone(), 'es')).toBe('3 de 5 hechas');
    expect(progressLine(milestone({ total: 1, done: 1 }), 'es')).toBe('1 de 1 hecha');
    expect(progressLine(milestone({ total: 0, done: 0 }))).toBe('No issues in it yet');
    expect(progressLine(milestone({ total: 0, done: 0 }), 'es')).toBe('Aún no tiene tareas');
  });

  test('what is still open agrees with its count', () => {
    expect(openLine(milestone({ total: 4, done: 3 }))).toBe('1 issue still open');
    expect(openLine(milestone())).toBe('2 issues still open');
    expect(openLine(milestone({ total: 4, done: 3 }), 'es')).toBe('queda 1 tarea abierta');
    expect(openLine(milestone(), 'es')).toBe('quedan 2 tareas abiertas');
  });
});

describe('a milestone against its day', () => {
  test('overdue only with its day past and work still open', () => {
    expect(isOverdue(milestone({ targetOn: '2026-12-25' }), TODAY)).toBe(true);
    expect(isOverdue(milestone({ targetOn: TODAY }), TODAY)).toBe(false);
    expect(isOverdue(milestone({ targetOn: '2026-12-25', done: 5 }), TODAY)).toBe(false);
    expect(isOverdue(milestone({ targetOn: null }), TODAY)).toBe(false);
    // Nothing in it, nothing late.
    expect(isOverdue(milestone({ targetOn: '2026-12-01', total: 0, done: 0 }), TODAY)).toBe(false);
  });

  test('reached, overdue, ahead or none, each said in words and not by colour alone', () => {
    const late = milestone({ targetOn: '2026-12-20' });
    expect(dayStanding(late, TODAY)).toBe('overdue');
    expect(dayWords(late, TODAY, 'en', sayDay)).toBe('Overdue since [2026-12-20]');
    expect(dayWords(late, TODAY, 'es', sayDay)).toBe('Atrasado desde el [2026-12-20]');

    const ahead = milestone({ targetOn: '2027-01-08' });
    expect(dayStanding(ahead, TODAY)).toBe('ahead');
    expect(dayWords(ahead, TODAY, 'en', sayDay)).toBe('by [2027-01-08]');
    expect(dayWords(ahead, TODAY, 'es', sayDay)).toBe('para el [2027-01-08]');

    const reached = milestone({ targetOn: '2026-12-20', done: 5 });
    expect(dayStanding(reached, TODAY)).toBe('reached');
    expect(dayWords(reached, TODAY, 'en', sayDay)).toBe('Reached');
    expect(dayWords(reached, TODAY, 'es', sayDay)).toBe('Alcanzado');

    const undated = milestone();
    expect(dayStanding(undated, TODAY)).toBe('none');
    expect(dayWords(undated, TODAY, 'en', sayDay)).toBe('No day set');
    expect(dayWords(undated, TODAY, 'es', sayDay)).toBe('Sin día fijado');
  });
});

describe('the board’s line and its order', () => {
  test('shows the first not yet reached, else the last, else none', () => {
    const done = milestone({ id: 'a', done: 5 });
    const going = milestone({ id: 'b' });
    const empty = milestone({ id: 'c', total: 0, done: 0 });
    expect(nextMilestone([done, going, empty])?.id).toBe('b');
    expect(nextMilestone([done, empty])?.id).toBe('c');
    expect(nextMilestone([done, milestone({ id: 'd', done: 5 })])?.id).toBe('d');
    expect(nextMilestone([])).toBeNull();
  });

  test('moving one a place up or down makes a new order and leaves the old one be', () => {
    const order = ['a', 'b', 'c'];
    expect(movedOrder(order, 'b', 'up')).toEqual(['b', 'a', 'c']);
    expect(movedOrder(order, 'b', 'down')).toEqual(['a', 'c', 'b']);
    expect(order).toEqual(['a', 'b', 'c']);
    expect(movedOrder(order, 'a', 'up')).toBeNull();
    expect(movedOrder(order, 'c', 'down')).toBeNull();
    expect(movedOrder(order, 'z', 'up')).toBeNull();
  });

  test('a card names its milestone once the board’s are known', () => {
    const names = new Map([[ID, 'Beta']]);
    expect(milestoneName(names, ID)).toBe('Beta');
    expect(milestoneName(names, OTHER)).toBeNull();
    expect(milestoneName(names, null)).toBeNull();
    expect(translate('en', 'milestone.cardMark', { name: 'Beta' })).toBe('Milestone: Beta');
    expect(translate('es', 'milestone.cardMark', { name: 'Beta' })).toBe('Hito: Beta');
  });
});

describe('the contracts', () => {
  const create = contracts['milestones.create'].body;
  const update = contracts['milestones.update'].body;
  const reorder = contracts['milestones.reorder'].body;

  test('a name is trimmed, kept to its length, and never blank or only hidden marks', () => {
    expect(create.parse({ name: '  Beta ' })).toEqual({ name: 'Beta' });
    expect(create.safeParse({ name: '   ' }).success).toBe(false);
    expect(create.safeParse({ name: '\u200B\u200B' }).success).toBe(false);
    expect(create.safeParse({ name: 'x'.repeat(MILESTONE_NAME_MAX + 1) }).success).toBe(false);
    expect(create.safeParse({ name: 'x'.repeat(MILESTONE_NAME_MAX) }).success).toBe(true);
  });

  test('a day is a calendar day or none', () => {
    expect(create.parse({ name: 'Beta', targetOn: '2027-03-31' }).targetOn).toBe('2027-03-31');
    expect(create.parse({ name: 'Beta', targetOn: null }).targetOn).toBeNull();
    expect(create.safeParse({ name: 'Beta', targetOn: 'next week' }).success).toBe(false);
    expect(update.parse({ targetOn: null })).toEqual({ targetOn: null });
  });

  test('a change must change something', () => {
    expect(update.safeParse({}).success).toBe(false);
    expect(update.parse({ name: 'Launch' })).toEqual({ name: 'Launch' });
  });

  test('an order names each milestone once', () => {
    expect(reorder.safeParse({ milestoneIds: [ID, OTHER] }).success).toBe(true);
    expect(reorder.safeParse({ milestoneIds: [ID, ID] }).success).toBe(false);
    expect(reorder.safeParse({ milestoneIds: ['beta'] }).success).toBe(false);
    expect(reorder.safeParse({ milestoneIds: [] }).success).toBe(true);
  });

  test('an issue takes a milestone, or null to clear it', () => {
    expect(updateIssueSchema.parse({ milestoneId: ID })).toEqual({ milestoneId: ID });
    expect(updateIssueSchema.parse({ milestoneId: null })).toEqual({ milestoneId: null });
    expect(updateIssueSchema.safeParse({ milestoneId: 'beta' }).success).toBe(false);
  });

  test('every issue answer carries its milestone, null when it has none', () => {
    const listed = contracts['issues.list'].response.shape.issues.element.shape;
    expect(Object.keys(listed)).toContain('milestoneId');
    const one = contracts['issues.get'].response.shape.issue.shape;
    expect(Object.keys(one)).toContain('milestoneId');
  });
});

describe('the board’s filter', () => {
  const card = {
    status: 'TODO' as const,
    priority: 'NONE' as const,
    assigneeId: null,
  };

  test('kept in the URL as milestone, an id or none', () => {
    expect(filterToQuery({ milestoneId: ID })).toBe(`milestone=${ID}`);
    expect(filterFromParams(new URLSearchParams(`milestone=${ID}`))).toEqual({ milestoneId: ID });
    expect(filterFromParams(new URLSearchParams('milestone=none'))).toEqual({
      milestoneId: NO_MILESTONE,
    });
    // A mangled one is dropped, so an old link still opens the board.
    expect(filterFromParams(new URLSearchParams('milestone=beta'))).toEqual({});
    expect(boardFilterSchema.safeParse({ milestoneId: 'none' }).success).toBe(true);
  });

  test('only the issues under it, or under none', () => {
    expect(matchesFilter({ ...card, milestoneId: ID }, { milestoneId: ID })).toBe(true);
    expect(matchesFilter({ ...card, milestoneId: OTHER }, { milestoneId: ID })).toBe(false);
    expect(matchesFilter({ ...card, milestoneId: null }, { milestoneId: NO_MILESTONE })).toBe(true);
    expect(matchesFilter({ ...card }, { milestoneId: NO_MILESTONE })).toBe(true);
    expect(matchesFilter({ ...card, milestoneId: ID }, { milestoneId: NO_MILESTONE })).toBe(false);
  });
});

describe('live', () => {
  const changed: ServerEvent = {
    type: 'milestone.changed',
    workspaceId: 'w1',
    projectId: 'p1',
    actorId: 'u1',
  };

  test('a milestone changed refreshes its board’s milestones and hill, and pulls that board alone', () => {
    expect(staleKeys(changed)).toEqual([
      ['milestones', 'w1', 'p1'],
      ['hill', 'w1', 'p1'],
    ]);
    expect(concernsBoard(changed, 'p1')).toBe(true);
    expect(concernsBoard(changed, 'p2')).toBe(false);
    // An open issue may have just lost its milestone.
    expect(concernsIssue(changed, 'i1')).toBe(true);
  });

  test('an issue changed refreshes its board’s milestones too: their counts moved', () => {
    const updated: ServerEvent = {
      type: 'issue.updated',
      workspaceId: 'w1',
      projectId: 'p1',
      issueId: 'i1',
      actorId: 'u1',
    };
    expect(staleKeys(updated)).toContainEqual(['milestones', 'w1', 'p1']);
  });
});

describe('in the activity and the history', () => {
  test('each change to a milestone reads as a sentence, in English and Spanish', () => {
    expect(describeEvent('milestone.created', { name: 'Beta' })).toBe('added the milestone Beta');
    expect(describeEvent('milestone.created', { name: 'Beta' }, 'es')).toBe('añadió el hito Beta');
    expect(describeEvent('milestone.updated', { name: 'Launch', from: 'Beta' })).toBe(
      'renamed the milestone Beta to Launch',
    );
    expect(describeEvent('milestone.updated', { name: 'Launch', from: 'Beta' }, 'es')).toBe(
      'cambió el nombre del hito Beta a Launch',
    );
    expect(describeEvent('milestone.updated', { name: 'Beta', targetOn: '2027-01-08' })).toBe(
      'moved the target day of the milestone Beta',
    );
    expect(describeEvent('milestone.updated', { name: 'Beta', targetOn: null }, 'es')).toBe(
      'movió el día previsto del hito Beta',
    );
    expect(describeEvent('milestone.updated', {})).toBe('edited the milestone');
    expect(describeEvent('milestone.reordered', { name: 'Web' })).toBe(
      'reordered a board’s milestones',
    );
    expect(describeEvent('milestone.reordered', {}, 'es')).toBe('reordenó los hitos de un tablero');
    expect(describeEvent('milestone.deleted', { name: 'Beta' })).toBe('deleted the milestone Beta');
    expect(describeEvent('milestone.deleted', { name: 'Beta' }, 'es')).toBe('borró el hito Beta');
  });

  test('an issue put under a milestone says so in its history', () => {
    const event = {
      eventType: 'issue.updated',
      from: null,
      to: null,
      fields: ['milestoneId'],
    };
    expect(historyLine(event)).toBe('changed the milestone');
    expect(historyLine(event, 'es')).toBe('cambió el hito');
  });
});

describe('the words', () => {
  const KEYS = Object.keys(en).filter(
    (key) =>
      key.startsWith('milestone.') ||
      key.includes('.milestone') ||
      key.includes('Milestone') ||
      key === 'board.milestones',
  ) as (keyof typeof en)[];

  test('every milestone word is in both languages, and the Spanish is its own', () => {
    expect(KEYS.length).toBeGreaterThan(40);
    for (const key of KEYS) {
      expect(es[key], key).toBeTruthy();
      if (/[a-z]{4}/.test(en[key]) && !['milestone.namePlaceholder'].includes(key)) {
        expect(es[key], key).not.toBe(en[key]);
      }
    }
  });

  test('British English with a curly apostrophe, and no long dashes', () => {
    for (const key of KEYS) {
      for (const text of [en[key], es[key]]) {
        expect(text, key).not.toMatch(/[–—']/);
      }
    }
    expect(en['milestone.label']).toBe('The board’s milestones');
  });

  test('a milestone is a hito in Spanish', () => {
    expect(es['issue.prop.milestone']).toBe('Hito');
    expect(es['milestone.title']).toBe('Hitos');
    expect(es['delete.kind.milestone']).toBe('hito');
    expect(es['board.filter.noMilestone']).toBe('Sin hito');
  });
});
