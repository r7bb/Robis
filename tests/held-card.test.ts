import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { moveChoices, priorityChoices } from '@robis/web/features/board/held-card.ts';

/*
 * A board card held still on a phone opens a menu of the board's columns,
 * to move it in one tap: in the board's own order, so the list reads as
 * the columns do, with the one it is in now marked.
 */

describe('moveChoices', () => {
  const columns = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;

  test('lists every column in the board order', () => {
    expect(moveChoices(columns, 'IN_REVIEW').map((choice) => choice.status)).toEqual([...columns]);
  });

  test('marks only the column the card is in now', () => {
    const here = moveChoices(columns, 'IN_REVIEW').filter((choice) => choice.here);
    expect(here.map((choice) => choice.status)).toEqual(['IN_REVIEW']);
  });

  test('a card in a column the board hides is marked nowhere', () => {
    expect(moveChoices(columns, 'CANCELED').some((choice) => choice.here)).toBe(false);
  });
});

describe('a held card’s priorities', () => {
  test('most urgent first, none last, with the card’s own marked', () => {
    expect(priorityChoices('MEDIUM')).toEqual([
      { priority: 'URGENT', here: false },
      { priority: 'HIGH', here: false },
      { priority: 'MEDIUM', here: true },
      { priority: 'LOW', here: false },
      { priority: 'NONE', here: false },
    ]);
  });
});

describe('deleting a card on a phone (UI review 2, finding G)', () => {
  const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
  const board = read('frontend/features/board/project-board.tsx');
  const menu = read('frontend/features/board/card-menu.tsx');

  test('the bin is not seen on the card on a touch screen, but stays for a screen reader and focus', () => {
    const header = board.slice(board.indexOf('function CardHeader'));
    const bin = header.slice(header.lastIndexOf('<span', header.indexOf('<DeleteButton')));
    // Visually hidden, not removed: a screen reader or keyboard still reaches
    // it, and the dialog can hand focus back to it.
    expect(bin).toMatch(/^<span className=\{`\$\{QUIET\} \[@media\(hover:none\)\]:sr-only`\}>/);
  });

  test('the held card’s menu offers Delete, set apart, for someone who may delete', () => {
    expect(menu).toContain("{t('card.delete')}");
    expect(menu).toContain('text-danger-soft');
    expect(board).toContain('onDelete={canDelete ? confirmDelete : null}');
  });

  test('which asks first, as ever: it presses the card’s own Delete once the menu has gone', () => {
    expect(menu).toContain('then.current = () => onDelete(issue.id);');
    expect(board).toContain('[data-delete-kind="issue"]');
    expect(board).toMatch(/confirmDelete = \(id: string\) =>[\s\S]{0,200}\?\.click\(\)/);
  });
});
