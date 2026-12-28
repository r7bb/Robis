import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * A board's header is two rows (UI review, finding 5), so the first card
 * starts high on the screen: the name with a dot for Synced and the view
 * switch; then the add box, Mine, Filter, Order, the cycle as a chip and
 * one More menu. The description lives in the name's hint, and on a phone
 * the add box gives way to the lime New button, which opens on the board.
 */

const source = (path: string) => readFileSync(join(import.meta.dir, '..', path), 'utf8');
const header = source('frontend/features/board/board-header.tsx');
const toolbar = source('frontend/features/board/board-toolbar.tsx');
const board = source('frontend/features/board/project-board.tsx');
const form = source('frontend/features/board/new-issue-form.tsx');

const between = (text: string, from: string, to: string) =>
  text.slice(text.indexOf(from), text.indexOf(to, text.indexOf(from)));

describe('the first row', () => {
  const row = between(header, '<TintMark', '<ViewSwitch');

  test('the name, its description in the hint and read with it, and Synced as a dot', () => {
    expect(row).toContain('<h1');
    expect(row).toContain('title={description ?? projectName}');
    expect(row).toContain('aria-describedby={description ? descriptionId : undefined}');
    expect(row).toContain('<SyncMark');
    // The words of a description are no longer a line of their own beside the name.
    expect(board).not.toContain('<BoardAbout');
  });

  test('on a phone the name has the row to itself and the view switch sits under it', () => {
    // UI review 3: the switch beside it cut a name to "Usability s...".
    expect(header).toContain('<div className="flex flex-wrap items-center gap-x-3 gap-y-2">');
    expect(header).toContain('grow basis-full items-center gap-2.5 sm:basis-0');
  });

  test('the dot says Synced aloud; offline or waiting, the full words show', () => {
    const mark = between(header, 'function SyncMark', 'function filterSummary');
    expect(mark).toContain('<span className="sr-only">{t(\'sync.synced\')}</span>');
    expect(mark).toContain('if (!online || pending > 0) return <SyncStatus');
  });
});

describe('the second row', () => {
  const row = between(header, 'mt-3 flex flex-wrap', '<FilterSummary');

  test('add, Mine and Filter, Order, the cycle chip, then More', () => {
    const at = (part: string) => row.indexOf(part);
    expect(at('<NewIssueForm')).toBeGreaterThan(-1);
    expect(at('<NewIssueForm')).toBeLessThan(at('<BoardFilters'));
    expect(at('<SortChoice')).toBeLessThan(at('<CycleChip'));
    expect(at('<CycleChip')).toBeLessThan(at('<BoardToolbar'));
  });

  test('one More menu holds Triage, Select issues, Watch, Favourite and the description first', () => {
    expect(toolbar).toContain('atMost={0}');
    const bar = between(toolbar, '<OverflowBar', '</OverflowBar>');
    const order = [
      '<TriageLink',
      '<SelectIssues',
      '<WatchBoard',
      '<FavouriteToggle',
      '<EditDescription',
    ];
    const places = order.map((part) => bar.indexOf(part));
    expect(places.every((place) => place > -1)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
  });

  test('while selecting, Done selecting is in the row, where focus comes back after a bulk change', () => {
    expect(row).toContain('ref={selection.button}');
    expect(row).toContain("t('board.doneSelecting')");
  });

  test('the cycle is a chip that opens its details, in the menu on a phone', () => {
    const cycles = source('frontend/features/cycles/cycle-bar.tsx');
    expect(cycles).toContain('aria-expanded={open}');
    expect(cycles).toContain("t('cycle.chip'");
    expect(toolbar).toContain('variant="menu"');
    expect(header).toContain('<CycleDetails');
  });
});

describe('on a phone', () => {
  test('the add box gives way to the lime New button, unless the board is empty', () => {
    expect(form).toContain("onPhone ? '' : 'hidden md:block'");
    expect(header).toContain('onPhone={counts.loaded && counts.total === 0}');
  });

  test('New issue from the palette or C opens quick capture on this board when the box is not shown', () => {
    const compose = between(board, 'const compose = () => {', '};');
    expect(compose).toContain('getClientRects().length === 0');
    expect(compose).toContain('openCapture(projectId)');
  });

  test('Order shows its word from a wide screen up, so Mine, Filter, Order and More share a line', () => {
    expect(header).toContain('sr-only md:not-sr-only');
    expect(toolbar).toContain('[@media(max-width:767px)]:[&_button[aria-haspopup=menu]]:size-11');
  });
});
