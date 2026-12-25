import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { valueWords } from '@robis/web/lib/agent-change-text.ts';
import { STATUS_NAMES } from '@robis/web/lib/status-names.ts';

const read = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');

describe('status names', () => {
  test('read in sentence case and British spelling, as the rest of the app does', () => {
    expect(STATUS_NAMES).toEqual({
      TODO: 'To do',
      IN_PROGRESS: 'In progress',
      IN_REVIEW: 'In review',
      DONE: 'Done',
      CANCELED: 'Cancelled',
    });
  });

  test('an agent’s suggested change names a status as the board does', () => {
    expect(valueWords('status', 'IN_REVIEW')).toBe(STATUS_NAMES.IN_REVIEW);
  });

  test('no screen keeps a status map of its own to drift from the board', () => {
    for (const path of [
      'frontend/lib/agent-change-text.ts',
      'frontend/features/sapha/sapha-answer.tsx',
    ]) {
      expect(read(path)).not.toMatch(/IN_PROGRESS: '/);
    }
  });

  test('the landing’s sample board names its columns the same way', () => {
    expect(read('frontend/features/landing/tile-board-model.ts')).toContain(
      "['To do', 'In progress', 'In review', 'Done']",
    );
    expect(read('frontend/features/landing/feature-scenes.tsx')).not.toContain("name: 'Todo'");
  });
});
