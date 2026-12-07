import { describe, expect, test } from 'bun:test';
import { keysIn } from '@robis/api/github-pull-requests';
import { branchName } from '@robis/web/features/issues/branch-name.ts';

/** The branch name an issue offers to copy, and that it links back. */
describe('branch names', () => {
  test('the key, then the title in plain words', () => {
    expect(branchName('WEB-12', 'Fix the login redirect')).toBe('web-12-fix-the-login-redirect');
  });

  test('punctuation and spacing become single dashes; accents are dropped', () => {
    expect(branchName('APP-3', '  Café menu: “Crème brûlée” isn’t shown!! ')).toBe(
      'app-3-cafe-menu-creme-brulee-isn-t-shown',
    );
  });

  test('a long title is cut between words', () => {
    const name = branchName(
      'OPS-401',
      'Move the nightly backups to the new storage bucket and check every restore',
    );
    expect(name).toBe('ops-401-move-the-nightly-backups-to-the-new-storage');
    expect(name.endsWith('-')).toBe(false);
  });

  test('a title with no Latin words is just the key', () => {
    expect(branchName('JP-7', 'ログインの修正')).toBe('jp-7');
    expect(branchName('JP-8', '!!!')).toBe('jp-8');
  });

  test('a pull request from the branch links to its issue', () => {
    const name = branchName('WEB-12', 'Fix the login redirect');
    expect(keysIn('', name)).toEqual([{ key: 'WEB', number: 12 }]);
  });

  test('only git-safe characters', () => {
    expect(branchName('A1-9', 'Spaces, slashes / and ~tilde^ ..dots')).toMatch(/^[a-z0-9-]+$/);
  });
});
