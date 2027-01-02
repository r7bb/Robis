import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { copiedWords } from '@robis/web/features/board/card-link-words.ts';
import { boardKeyFor } from '@robis/web/lib/board-keys.ts';
import { translate } from '@robis/web/lib/i18n/translate.ts';

const press = (
  key: string,
  held: Partial<Record<'ctrlKey' | 'metaKey' | 'altKey', boolean>> = {},
) => boardKeyFor({ key, ctrlKey: false, metaKey: false, altKey: false, ...held });

describe('Y on a board card', () => {
  test('copies its link, as Y does on the issue’s page', () => {
    expect(press('y')).toEqual({ id: 'copy-link' });
  });

  test('is a plain Y: Shift-Y copies the branch name, and the browser’s own keys are left be', () => {
    expect(press('Y')).toEqual({ id: 'copy-branch' });
    expect(press('y', { metaKey: true })).toBeNull();
    expect(press('y', { ctrlKey: true })).toBeNull();
  });

  test('is wired to the focused card and its note is drawn on the board', () => {
    const keys = readFileSync('frontend/features/board/use-board-keyboard.ts', 'utf8');
    expect(keys).toContain("'copy-link': onCard(copyLink)");
    expect(keys).toContain("'copy-branch': onCard(copyBranch)");
    const board = readFileSync('frontend/features/board/project-board.tsx', 'utf8');
    expect(board).toContain('<CopiedNote note={linkCopy.note} />');
  });
});

describe('the note after copying', () => {
  test('names the issue whose link was copied, or says it could not be', () => {
    expect(copiedWords('copied', 'link', 'WR-4', 'en')).toBe('Link to WR-4 copied');
    expect(copiedWords('failed', 'link', 'WR-4', 'en')).toBe('Could not copy');
    expect(copiedWords(null, 'link', 'WR-4', 'en')).toBeNull();
  });

  test('is said in Spanish too, and the help names the key', () => {
    expect(copiedWords('copied', 'link', 'WR-4', 'es')).toBe('Enlace a WR-4 copiado');
    expect(translate('en', 'keys.does.copyLink')).toBe('Copy its link');
    expect(translate('es', 'keys.does.copyLink')).toBe('Copiar su enlace');
  });
});

describe('Shift-Y on a board card', () => {
  test('says the branch name was copied, naming the issue, in both languages', () => {
    expect(copiedWords('copied', 'branch', 'WR-4', 'en')).toBe('Branch name for WR-4 copied');
    expect(copiedWords('copied', 'branch', 'WR-4', 'es')).toBe('Nombre de rama de WR-4 copiado');
    expect(copiedWords('failed', 'branch', 'WR-4', 'en')).toBe('Could not copy');
  });

  test('copies the same branch name as the issue’s page', () => {
    const hook = readFileSync('frontend/features/board/card-link-copy.tsx', 'utf8');
    expect(hook).toContain('void copy(branchName(card.key, card.title))');
    expect(translate('en', 'keys.does.copyBranch')).toBe(
      'Copy its branch name, for a pull request',
    );
  });
});
