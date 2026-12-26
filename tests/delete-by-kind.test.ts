import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The board's delete key presses the card's own delete button. Its label
 * follows the chosen language ("Delete issue", "Borrar tarea"), so the key
 * finds the button by what it deletes, never by its words.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('the delete key on a board', () => {
  test('the shared delete button says what it deletes, whatever the language', () => {
    expect(source('frontend/components/delete-button.tsx')).toContain('data-delete-kind={kind}');
  });

  test('finds the issue’s button by kind, not by an English label', () => {
    const keys = source('frontend/features/board/use-board-keyboard.ts');
    expect(keys).toContain('button[data-delete-kind="issue"]');
    expect(keys).not.toMatch(/aria-label\^="Delete/);
  });
});
