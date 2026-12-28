import { describe, expect, test } from 'bun:test';
import {
  createProjectSchema,
  DECISION_TITLE_MAX,
  decisionLineAt,
  deriveProjectKey,
  followUpsIn,
  isReservedProjectKey,
  markDecisionLine,
  markFollowUp,
} from '@robis/shared';

/**
 * Recording a decision from a meeting's notes: the line the caret is on
 * (or the words selected) start the decision, and once it is made that
 * line carries its key, as a follow-up line carries its issue's.
 */

const NOTES = [
  'Retro, 24 Nov',
  '',
  'Decision: we ship on Fridays',
  '- [ ] Send the budget to finance',
  '  * Keep the deploy window at four  ',
  'Agreed: Ana owns the release notes (DEC-3)',
].join('\n');

/** Where a line starts in the notes, for a caret placed on it. */
const startOf = (line: number) =>
  NOTES.split('\n')
    .slice(0, line)
    .reduce((sum, raw) => sum + raw.length + 1, 0);

describe('the line a decision starts from', () => {
  test('the caret’s line, without its bullet or label', () => {
    expect(decisionLineAt(NOTES, startOf(2) + 4, startOf(2) + 4)).toEqual({
      line: 2,
      raw: 'Decision: we ship on Fridays',
      title: 'we ship on Fridays',
      statement: 'we ship on Fridays',
      key: null,
    });
    expect(decisionLineAt(NOTES, startOf(4), startOf(4))).toMatchObject({
      line: 4,
      title: 'Keep the deploy window at four',
    });
    expect(decisionLineAt(NOTES, startOf(3), startOf(3))).toMatchObject({
      title: 'Send the budget to finance',
    });
  });

  test('a caret at the very end of the notes is on the last line', () => {
    expect(decisionLineAt(NOTES, NOTES.length, NOTES.length)).toMatchObject({
      line: 5,
      title: 'Ana owns the release notes',
      key: 'DEC-3',
    });
  });

  test('a selection is taken as written, and marks its last line', () => {
    const from = startOf(2) + 'Decision: '.length;
    const to = startOf(3) + '- [ ] Send the budget'.length;
    expect(decisionLineAt(NOTES, from, to)).toEqual({
      line: 3,
      raw: '- [ ] Send the budget to finance',
      title: 'we ship on Fridays Send the budget',
      statement: 'we ship on Fridays Send the budget',
      key: null,
    });
  });

  test('a blank line has nothing to record', () => {
    expect(decisionLineAt(NOTES, startOf(1), startOf(1))).toBeNull();
    expect(decisionLineAt('', 0, 0)).toBeNull();
    expect(decisionLineAt('- [ ] ', 3, 3)).toBeNull();
  });

  test('a long line is cut for the title and kept whole as the statement', () => {
    const long = `Decision: ${'word '.repeat(60).trim()}`;
    const found = decisionLineAt(long, 0, 0)!;
    expect(found.title.length).toBeLessThanOrEqual(DECISION_TITLE_MAX);
    expect(found.title.endsWith('…')).toBe(true);
    expect(found.statement).toBe('word '.repeat(60).trim());
  });
});

describe('marking the line', () => {
  test('the line ends with the decision’s key and the rest stays as written', () => {
    const marked = markDecisionLine(
      NOTES,
      { line: 2, raw: 'Decision: we ship on Fridays' },
      'DEC-7',
    );
    expect(marked.split('\n')[2]).toBe('Decision: we ship on Fridays (DEC-7)');
    expect(marked.split('\n').filter((_, i) => i !== 2)).toEqual(
      NOTES.split('\n').filter((_, i) => i !== 2),
    );
  });

  test('trailing spaces go before the key', () => {
    const raw = '  * Keep the deploy window at four  ';
    expect(markDecisionLine(NOTES, { line: 4, raw }, 'DEC-8').split('\n')[4]).toBe(
      '  * Keep the deploy window at four (DEC-8)',
    );
  });

  test('a line moved since is found where it went; one gone is left alone', () => {
    const moved = `New first line\n${NOTES}`;
    const marked = markDecisionLine(
      moved,
      { line: 2, raw: 'Decision: we ship on Fridays' },
      'DEC-9',
    );
    expect(marked.split('\n')[3]).toBe('Decision: we ship on Fridays (DEC-9)');
    expect(markDecisionLine('Something else', { line: 0, raw: 'Gone' }, 'DEC-9')).toBe(
      'Something else',
    );
  });

  test('a line that already carries the key is not marked twice', () => {
    const raw = 'Agreed: Ana owns the release notes (DEC-3)';
    expect(markDecisionLine(NOTES, { line: 5, raw }, 'DEC-3')).toBe(NOTES);
  });
});

describe('a decided follow-up is still a follow-up', () => {
  test('a decision’s key is not taken for an issue’s', () => {
    const notes = markDecisionLine(
      NOTES,
      { line: 3, raw: '- [ ] Send the budget to finance' },
      'DEC-4',
    );
    expect(followUpsIn(notes)).toEqual([
      { line: 3, text: 'Send the budget to finance', done: false, key: null },
    ]);
  });

  test('making its issue keeps the decision’s key on the line', () => {
    const notes = markDecisionLine(
      NOTES,
      { line: 3, raw: '- [ ] Send the budget to finance' },
      'DEC-4',
    );
    const filed = markFollowUp(notes, 3, 'OPS-2');
    expect(filed.split('\n')[3]).toBe('- [x] Send the budget to finance (OPS-2) (DEC-4)');
    expect(followUpsIn(filed)[0]).toMatchObject({ done: true, key: 'OPS-2' });
  });
});

describe('a board keyed DEC', () => {
  test('its issue key, written first, stays the issue’s; the mark after it is the decision', () => {
    const notes = '- [ ] Ship the export';
    const filed = markFollowUp(notes, 0, 'DEC-12');
    expect(filed).toBe('- [x] Ship the export (DEC-12)');
    // Filed, so never offered as an issue again.
    expect(followUpsIn(filed)[0]).toMatchObject({ done: true });
    const decided = markDecisionLine(filed, { line: 0, raw: filed }, 'DEC-4');
    expect(decided).toBe('- [x] Ship the export (DEC-12) (DEC-4)');
    expect(followUpsIn(decided)).toEqual([
      { line: 0, text: 'Ship the export', done: true, key: 'DEC-12' },
    ]);
    expect(decisionLineAt(decided, 0, 0)).toMatchObject({
      title: 'Ship the export',
      key: 'DEC-4',
    });
  });

  test('a DEC key before an issue key is no decision mark', () => {
    const line = '- [x] Ship the export (DEC-12) (OPS-2)';
    expect(followUpsIn(line)[0]).toMatchObject({ key: 'OPS-2', done: true });
    expect(decisionLineAt(line, 0, 0)?.key).toBeNull();
  });

  test('a mark is a decision’s only as written, in capitals', () => {
    const line = '- [ ] Ship the export (dec-4)';
    expect(decisionLineAt(line, 0, 0)?.key).toBeNull();
    expect(followUpsIn(line)[0]).toMatchObject({ key: 'DEC-4', done: true });
  });

  test('a new board is never keyed DEC: refused when asked for, passed over when derived', () => {
    expect(isReservedProjectKey('DEC')).toBe(true);
    expect(isReservedProjectKey('DECK')).toBe(false);
    expect(createProjectSchema.safeParse({ name: 'Decisions', key: 'DEC' }).success).toBe(false);
    expect(createProjectSchema.safeParse({ name: 'Decks', key: 'DECK' }).success).toBe(true);
    // Derived as before; the server then passes over a reserved key as over a taken one.
    expect(deriveProjectKey('Decisions')).toBe('DEC');
  });
});

describe('a line marked after it moved', () => {
  test('of two identical lines, the one nearest where it was', () => {
    const notes = ['Agreed: ship', 'a', 'b', 'c', 'New', 'Agreed: ship'].join('\n');
    // It was line 4; a line was added above it, so it is line 5 now.
    const marked = markDecisionLine(notes, { line: 4, raw: 'Agreed: ship' }, 'DEC-2');
    expect(marked.split('\n')).toEqual([
      'Agreed: ship',
      'a',
      'b',
      'c',
      'New',
      'Agreed: ship (DEC-2)',
    ]);
  });
});
