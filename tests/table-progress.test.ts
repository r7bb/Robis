import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The table shows each parent's sub-issues done of all, as a card does:
 * the same mark from the same count, on a wide screen and a phone.
 */

const read = (file: string) =>
  readFileSync(join(import.meta.dir, '../frontend/features/board', file), 'utf8').replace(
    /\s+/g,
    ' ',
  );

const MARK = '<SubIssueProgressMark progress={progress.get(issue.id)} />';

describe('sub-issue progress in the table', () => {
  test('sits after the title in the wide table, before the folded count', () => {
    const wide = read('board-table.tsx');
    expect(wide).toContain(`${MARK} <FoldedCount id={issue.id} nest={nest} />`);
  });

  test('sits beside the key in the phone list', () => {
    expect(read('board-table-phone.tsx')).toContain(`<> ${MARK} <FoldedCount`);
  });

  test('comes from the count the cards use, for every issue on the board', () => {
    const board = read('project-board.tsx');
    expect(board).toContain('const progress = subIssueProgress(board.issues);');
    expect(board).toContain('progress={progress}');
    expect(read('other-view.tsx')).toContain('progress={progress}');
  });
});
