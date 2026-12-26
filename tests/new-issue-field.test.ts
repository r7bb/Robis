import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';

/**
 * The board's new issue field is how other parts of the page know a board
 * is there (its keys win over the ones that work everywhere), where C goes
 * when quick capture would otherwise open, and where the empty board's
 * button moves to. Its label follows the chosen language ("New issue
 * title", "Título de la nueva tarea"), so each finds it by what it is,
 * never by its English words.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const BY_LABEL = /aria-label[\^*$]?="New issue title"/;

describe('the board’s new issue field', () => {
  test('says what it is, whatever the language', () => {
    const form = source('frontend/features/board/new-issue-form.tsx');
    expect(form).toContain('data-new-issue');
    expect(form).toContain("aria-label={t('board.newIssueTitle')}");
  });

  test('is found by what it is, not by an English label', () => {
    for (const path of [
      'frontend/lib/key-guard.ts',
      'frontend/features/capture/quick-capture.tsx',
    ]) {
      const code = source(path);
      expect(code).toContain('input[data-new-issue]');
      expect(code).not.toMatch(BY_LABEL);
    }
    const empty = EMPTY_VIEWS.issues.action;
    expect(empty && 'focus' in empty ? empty.focus : '').toBe('input[data-new-issue]');
  });

  test('the board’s More button is named in the reader’s language', () => {
    const toolbar = source('frontend/features/board/board-toolbar.tsx');
    expect(toolbar).toContain("moreLabel={t('board.moreActions')}");
    expect(source('frontend/components/overflow-bar.tsx')).toContain('aria-label={moreLabel}');
  });
});
