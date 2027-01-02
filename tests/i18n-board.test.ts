import { describe, expect, test } from 'bun:test';
import {
  BOARD_SORTS,
  ISSUE_PRIORITIES,
  NUDGE_GUIDES,
  TABLE_COLUMNS,
  targetSpan,
} from '@robis/shared';
import { blockedTitle, holdsUpChip, keysPhrase } from '@robis/web/features/board/board-blocks.ts';
import { viewName } from '@robis/web/features/board/board-view.ts';
import { cardChoices } from '@robis/web/features/board/card-choices.ts';
import { customerChip } from '@robis/web/features/board/card-customers.ts';
import { filterChips } from '@robis/web/features/board/filter-chips.ts';
import { groupEstimate } from '@robis/web/features/board/folded-groups.ts';
import { gapLabel, gapPlace } from '@robis/web/features/board/gap-add.ts';
import { changeSaying } from '@robis/web/features/board/move-undo.ts';
import { groupRows } from '@robis/web/features/board/table-group.ts';
import { columnName } from '@robis/web/features/board/table-sort.ts';
import { addedLine, carriedChip, daysLeftLine } from '@robis/web/features/cycles/cycle-days.ts';
import { copyFor, stepsFor } from '@robis/web/features/sandbox/two-windows-model.ts';
import { sortName } from '@robis/web/lib/board-sort.ts';
import { describeResult } from '@robis/web/lib/bulk-result.ts';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { cycleHoursLine, estimateLine } from '@robis/web/lib/estimate.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { noPriorityLabel, priorityLabel } from '@robis/web/lib/priority-names.ts';
import { targetChip } from '@robis/web/lib/target-words.ts';

/**
 * The board (C9) in the reader's language: its words come from the message
 * files, English word for word as before, and the helpers that build its
 * sentences take the language, English unless told.
 */

const by = new Date('2026-12-02T09:00:00Z');

describe('the board’s names for things', () => {
  test('priorities come from one place, the words the badges always said', () => {
    expect(ISSUE_PRIORITIES.map((p) => priorityLabel(p))).toEqual([
      'None',
      'Low',
      'Medium',
      'High',
      'Urgent',
    ]);
    expect(priorityLabel('URGENT', 'es')).toBe('Urgente');
    expect(noPriorityLabel()).toBe('No priority');
    expect(noPriorityLabel('es')).toBe('Sin prioridad');
  });

  test('views, orders and table columns keep their English, and have Spanish', () => {
    expect(viewName('board')).toBe('Board');
    expect(viewName('timeline', 'es')).toBe('Cronograma');
    expect(BOARD_SORTS.map((sort) => sortName(sort))).toEqual([
      'By hand',
      'Priority',
      'Estimate',
      'Due day',
      'Newest',
      'Holding up others',
      'Most requested',
    ]);
    expect(sortName('manual', 'es')).toBe('A mano');
    expect(sortName('requested', 'es')).toBe('Más pedidas');
    expect(TABLE_COLUMNS.map((column) => columnName(column))).toEqual([
      'Key',
      'Title',
      'Status',
      'Priority',
      'Assignee',
      'Due',
      'Estimate',
      'Cycle',
    ]);
    expect(columnName('assignee', 'es')).toBe('Asignada a');
  });

  test('the empty board says in both languages what its empty view says in English', () => {
    const view = EMPTY_VIEWS.issues;
    expect(en['board.empty']).toBe(view.title);
    expect(en['board.emptyBody']).toBe(view.body);
    expect(en['board.emptyBody']).toBe(NUDGE_GUIDES.create_issue.summary);
    expect(en['board.addFirst']).toBe(view.action?.label ?? '');
    expect(es['board.empty']).toBe('Este tablero está vacío');
  });
});

describe('a card’s chips in Spanish', () => {
  test('what it waits on and what it holds up', () => {
    expect(keysPhrase(['A-1', 'A-2'], 'es')).toBe('A-1 y A-2');
    expect(keysPhrase(['A-1', 'A-2', 'A-3', 'A-4', 'A-5'], 'es')).toBe('A-1, A-2, A-3 y 2 más');
    expect(blockedTitle(['REL-4'], 'es')).toBe('Esperando a REL-4');
    expect(blockedTitle(undefined, 'es')).toBe('Esperando a una tarea sin terminar');
    expect(holdsUpChip(['A-1'], 'es')).toEqual({
      text: 'Frena 1',
      title: 'Frena a A-1: terminar esta la libera',
    });
    expect(holdsUpChip(['A-1', 'A-2'])?.title).toBe(
      'Holding up A-1 and A-2: finishing this frees them',
    );
  });

  test('customers, carried cycles and estimates', () => {
    expect(customerChip(1, 'es')).toEqual({ text: '1 cliente', sentence: 'La pidió 1 cliente' });
    expect(customerChip(3, 'es')?.text).toBe('3 clientes');
    expect(carriedChip(1, false)).toBe('2nd cycle');
    expect(carriedChip(2, false, 'es')).toBe('3.º ciclo');
    expect(estimateLine(180, 0, 'es')?.title).toBe('Estimada en 3h, nada registrado aún');
    expect(estimateLine(60, 90, 'es')?.title).toBe(
      '1h 30m registrado, 30m por encima de la estimación de 1h',
    );
    expect(groupEstimate([{ estimateMinutes: 120 }], 'es')?.title).toBe('2h estimado en total');
  });

  test('a resolve target, its span in Spanish words and in English as before', () => {
    const chip = targetChip(
      { state: 'near', by, hours: 168 },
      'HIGH',
      new Date('2026-12-02T06:00:00Z'),
      'es',
    );
    expect(chip.text).toBe('Objetivo en 3h');
    expect(chip.title).toMatch(
      /^Resolver antes del .+: las tareas de prioridad alta se resuelven aquí en una semana$/,
    );
    for (const hours of [1, 4, 24, 48, 168, 336, 720]) {
      const english = targetChip({ state: 'past', by, hours }, 'LOW', by).title;
      expect(english.endsWith(`within ${targetSpan(hours)}`)).toBe(true);
    }
  });
});

describe('the board’s sentences in Spanish', () => {
  test('adding in a gap', () => {
    const column = [
      { id: 'a', key: 'GTM-3', title: 'A', status: 'TODO', position: 'a0', pending: false },
      { id: 'b', key: 'GTM-7', title: 'B', status: 'TODO', position: 'a1', pending: false },
    ] as const;
    expect(gapLabel(column, 1, 'Por hacer', 'es')).toBe('Añadir una tarea entre GTM-3 y GTM-7');
    expect(gapPlace([], 0, 'En curso', 'es')).toBe('en En curso');
    expect(gapLabel([], 0, 'In progress')).toBe('Add an issue to In progress');
  });

  test('a filter no longer listed, the undo note and the card’s menu', () => {
    const fields = [{ field: 'labelId' as const, name: 'Etiqueta', any: '', options: [] }];
    expect(filterChips({ labelId: 'gone' }, fields, null, 'es')).toEqual([
      { field: 'labelId', name: 'Etiqueta', value: 'una que no está en la lista' },
    ]);
    const names = { status: () => 'Hecho', priority: () => 'Alta' };
    const moved = { id: 'i', key: 'A-1', to: 'DONE', back: { status: 'TODO', position: 'a' } };
    expect(changeSaying(moved as never, names, 'es')).toBe('A-1 movida a Hecho');
    const card = { id: 'i', status: 'TODO', priority: 'HIGH', assigneeId: null } as const;
    const noop = () => {};
    const acts = {
      open: noop,
      openNewTab: noop,
      copyLink: async () => {},
      copyBranch: async () => {},
      move: noop,
      priority: noop,
      take: noop,
    };
    const choices = cardChoices(card, ['TODO'], 'me', names, acts, true, 'es');
    expect(choices.map((c) => c.label).slice(0, 5)).toEqual([
      'Abrir',
      'Abrir en una pestaña nueva',
      'Quedármela',
      'Copiar enlace',
      'Copiar el nombre de la rama',
    ]);
    expect(choices[4]?.done).toBe('Nombre de rama copiado');
    expect(choices.find((c) => c.group)?.group).toBe('Mover a');
  });

  test('what a change to many did', () => {
    expect(
      describeResult(
        {
          changed: ['a', 'b'],
          skipped: [
            { id: 'c', reason: 'unchanged' },
            { id: 'd', reason: 'unchanged' },
          ],
        },
        'es',
      ),
    ).toBe('Cambiadas 2 tareas. Sin cambiar 2: 2 ya estaban así.');
  });

  test('the table’s groups', () => {
    const rows = [
      { id: 'a', status: 'DONE', priority: 'NONE', assigneeId: null, assigneeName: null },
    ] as const;
    const context = { cycleNames: new Map(), cycleOrder: new Map(), locale: 'es' as const };
    expect(groupRows(rows, 'status', context)[0]?.label).toBe('Hecho');
    expect(groupRows(rows, 'priority', context)[0]?.label).toBe('Sin prioridad');
    expect(groupRows(rows, 'assignee', context)[0]?.label).toBe('Nadie');
    expect(groupRows(rows, 'cycle', context)[0]?.label).toBe('Sin ciclo');
  });
});

describe('around the board in Spanish', () => {
  test('the demo’s invitation to a second window', () => {
    const invite = copyFor('invite', { phone: false, second: false }, 'es');
    expect(invite.title).toBe('Míralo llegar en directo');
    expect(invite.action).toBe('Abrir una segunda ventana');
    expect(copyFor('invite', { phone: true, second: false }).action).toBe('Open a second tab');
    expect(stepsFor('watch', true, 'es').map((step) => step.label)).toEqual([
      'Abre este tablero en una segunda pestaña',
      'Mueve una tarjeta o cambia un título en una pestaña',
      'Vuelve: el cambio ya está aquí',
    ]);
  });

  test('the cycle line', () => {
    expect(daysLeftLine('2026-12-01', '2026-12-14', 'es')).toBe('quedan 13 días');
    expect(daysLeftLine('2026-12-01', '2026-12-02', 'es')).toBe('queda 1 día');
    expect(daysLeftLine('2026-12-01', '2026-12-14')).toBe('13 days left');
    expect(addedLine(2, 'es')).toBe(' · 2 añadidas a mitad de ciclo');
    expect(cycleHoursLine({ estimatedMinutes: 600, estimatedDoneMinutes: 0 }, 'es')).toBe(
      ' · 0h de 10h estimadas hechas',
    );
    expect(cycleHoursLine({ estimatedMinutes: 600, estimatedDoneMinutes: 0 })).toBe(
      ' · 0h of 10h estimated done',
    );
  });
});
