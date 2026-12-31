import { describe, expect, test } from 'bun:test';
import {
  type BoardStateLike,
  boardColumns,
  columnKeyOf,
  type IssueSnapshot,
  movedOrder,
  placeOf,
  planRestore,
  type RestoreFacts,
  statesIn,
  statusNameOf,
} from '@robis/shared';
import { countByStatus, keyColumns } from '@robis/web/features/board/board-classes.ts';
import { readFolded } from '@robis/web/features/board/folded-columns.ts';
import { changeSaying, undoable } from '@robis/web/features/board/move-undo.ts';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { issueCommands } from '@robis/web/lib/page-commands.ts';
import { concernsBoard, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * A board's own statuses, decided without a database or a screen: the
 * columns they make and in what order, which column a card is in and what
 * a drop there sets, where an issue goes when its status is deleted, and
 * how its history and the palette name them.
 */

const DESIGN = 'aaaaaaaa-0000-4000-8000-000000000001';
const SPEC = 'aaaaaaaa-0000-4000-8000-000000000002';
const WAITING = 'aaaaaaaa-0000-4000-8000-000000000003';
const WONT_FIX = 'aaaaaaaa-0000-4000-8000-000000000004';
const GONE = 'aaaaaaaa-0000-4000-8000-000000000009';

const STATES: BoardStateLike[] = [
  // Out of order on purpose: the columns put them right.
  { id: WONT_FIX, category: 'CANCELED', name: 'Won’t fix', colour: 'slate', position: 0 },
  { id: SPEC, category: 'IN_PROGRESS', name: 'Spec', colour: 'sky', position: 1 },
  { id: WAITING, category: 'IN_REVIEW', name: 'Waiting on client', colour: 'amber', position: 0 },
  { id: DESIGN, category: 'IN_PROGRESS', name: 'In design', colour: 'violet', position: 0 },
];

describe('the columns a board’s own statuses make', () => {
  test('with none of its own, the usual four, keyed by their category', () => {
    expect(boardColumns([]).map((c) => c.key)).toEqual([
      'TODO',
      'IN_PROGRESS',
      'IN_REVIEW',
      'DONE',
    ]);
    expect(boardColumns([]).every((c) => c.stateId === null && c.name === null)).toBe(true);
  });

  test('each category’s own first, then the board’s in their order; Cancelled only for its own', () => {
    const columns = boardColumns(STATES);
    expect(columns.map((c) => c.name ?? c.key)).toEqual([
      'TODO',
      'IN_PROGRESS',
      'In design',
      'Spec',
      'IN_REVIEW',
      'Waiting on client',
      'DONE',
      'Won’t fix',
    ]);
    expect(columns.find((c) => c.key === DESIGN)).toEqual({
      key: DESIGN,
      status: 'IN_PROGRESS',
      stateId: DESIGN,
      name: 'In design',
      colour: 'violet',
    });
    // The list given is left as it was.
    expect(STATES[0]?.id).toBe(WONT_FIX);
  });

  test('a category’s own in their order, and moved a step up or down', () => {
    expect(statesIn(STATES, 'IN_PROGRESS').map((s) => s.id)).toEqual([DESIGN, SPEC]);
    expect(movedOrder(STATES, SPEC, -1)).toEqual([SPEC, DESIGN]);
    expect(movedOrder(STATES, DESIGN, 1)).toEqual([SPEC, DESIGN]);
    // Already at that end, alone in its category, or not there: nothing to send.
    expect(movedOrder(STATES, DESIGN, -1)).toBeNull();
    expect(movedOrder(STATES, WAITING, 1)).toBeNull();
    expect(movedOrder(STATES, GONE, 1)).toBeNull();
  });
});

describe('which column a card is in, and what a drop sets', () => {
  const columns = boardColumns(STATES);

  test('in one of the board’s own while it is inside its category', () => {
    expect(columnKeyOf({ status: 'IN_PROGRESS', stateId: DESIGN }, columns)).toBe(DESIGN);
    expect(columnKeyOf({ status: 'IN_PROGRESS', stateId: null }, columns)).toBe('IN_PROGRESS');
    expect(columnKeyOf({ status: 'TODO' }, columns)).toBe('TODO');
  });

  test('a status deleted, or not in its category, falls back to the category’s own', () => {
    expect(columnKeyOf({ status: 'IN_PROGRESS', stateId: GONE }, columns)).toBe('IN_PROGRESS');
    expect(columnKeyOf({ status: 'DONE', stateId: DESIGN }, columns)).toBe('DONE');
    // Deleting it leaves the board's columns without it: its cards go home.
    const after = boardColumns(STATES.filter((s) => s.id !== DESIGN));
    expect(columnKeyOf({ status: 'IN_PROGRESS', stateId: DESIGN }, after)).toBe('IN_PROGRESS');
  });

  test('dropped in a column of the board’s own, it takes that and its category; in a built-in one, none', () => {
    const waiting = columns.find((c) => c.key === WAITING)!;
    expect(placeOf(waiting)).toEqual({ status: 'IN_REVIEW', stateId: WAITING });
    const review = columns.find((c) => c.key === 'IN_REVIEW')!;
    expect(placeOf(review)).toEqual({ status: 'IN_REVIEW', stateId: null });
  });

  test('a move between columns of one category is still a move to undo', () => {
    expect(undoable('IN_PROGRESS', DESIGN)).toBe(true);
    expect(undoable(DESIGN, DESIGN)).toBe(false);
  });

  test('counts and keyboard order go by column', () => {
    const cards = [
      { id: 'a', status: 'IN_PROGRESS' as const, stateId: DESIGN },
      { id: 'b', status: 'IN_PROGRESS' as const, stateId: null },
      { id: 'c', status: 'IN_PROGRESS' as const, stateId: DESIGN },
    ];
    const keyOf = (card: (typeof cards)[number]) => columnKeyOf(card, columns);
    expect(countByStatus(cards, keyOf)).toEqual(
      new Map([
        [DESIGN, 2],
        ['IN_PROGRESS', 1],
      ]),
    );
    expect(keyColumns(['IN_PROGRESS', DESIGN], [], cards, null, keyOf)).toEqual([
      ['b'],
      ['a', 'c'],
    ]);
    expect(keyColumns(['IN_PROGRESS', DESIGN], [DESIGN], cards, null, keyOf)).toEqual([['b'], []]);
  });

  test('a column of the board’s own can be folded and remembered by its id', () => {
    expect(readFolded(JSON.stringify(['DONE', DESIGN, 'nonsense']))).toEqual(['DONE', DESIGN]);
  });
});

describe('how a board’s own status is named', () => {
  const named = (status: string) => status.toLowerCase();

  test('by its own name while in it; by its category’s otherwise', () => {
    expect(statusNameOf({ status: 'IN_PROGRESS', stateId: DESIGN }, STATES, named)).toBe(
      'In design',
    );
    expect(statusNameOf({ status: 'IN_PROGRESS', stateId: GONE }, STATES, named)).toBe(
      'in_progress',
    );
    expect(statusNameOf({ status: 'TODO', stateId: DESIGN }, STATES, named)).toBe('todo');
  });

  test('the undo note says the column it went to', () => {
    const move = {
      id: 'i1',
      key: 'WR-6',
      to: 'IN_PROGRESS',
      column: DESIGN,
      toName: 'In design',
      back: { status: 'TODO', stateId: null, position: 'a' },
    } as const;
    expect(changeSaying(move, { status: named, priority: named })).toBe('Moved WR-6 to In design');
  });

  test('its history says where it went', () => {
    const base = { eventType: 'issue.status_changed', fields: ['stateId', 'status'] };
    expect(historyLine({ ...base, from: 'TODO', to: 'IN_PROGRESS', state: 'In design' })).toBe(
      'moved it from To do to In design',
    );
    expect(
      historyLine({
        eventType: 'issue.updated',
        from: null,
        to: 'IN_PROGRESS',
        fields: ['stateId', 'position'],
        state: 'Spec',
      }),
    ).toBe('moved it to Spec');
    // Back to its category's own, named by the category.
    expect(
      historyLine({
        eventType: 'issue.updated',
        from: null,
        to: 'IN_PROGRESS',
        fields: ['stateId'],
        state: null,
      }),
    ).toBe('moved it to In progress');
    expect(historyLine({ ...base, from: 'TODO', to: 'DONE', fields: ['status'] })).toBe(
      'moved it from To do to Done',
    );
  });

  test('the activity log says what was done to them', () => {
    expect(describeEvent('board_state.created', { name: 'In design' })).toBe(
      'added the status In design',
    );
    expect(describeEvent('board_state.updated', { name: 'Spec', from: 'In design' })).toBe(
      'renamed the status In design to Spec',
    );
    expect(describeEvent('board_state.deleted', { name: 'Spec' })).toBe('deleted the status Spec');
  });

  test('the palette offers the board’s own statuses by name, and moves to the one chosen', () => {
    const columns = boardColumns(STATES);
    const chosen: string[] = [];
    const [parent] = issueCommands({
      issueKey: 'WR-6',
      status: 'IN_PROGRESS',
      statusLabel: named,
      setStatus: () => undefined,
      columns,
      current: DESIGN,
      setColumn: (column) => chosen.push(column.key),
    });
    expect(parent?.hint).toBe('In design');
    const titles = parent?.children?.map((c) => c.title) ?? [];
    expect(titles).toContain('Change status to Spec');
    expect(titles).toContain('Change status to in_progress');
    expect(titles).not.toContain('Change status to In design');
    parent?.children?.find((c) => c.title === 'Change status to Spec')?.run?.();
    expect(chosen).toEqual([SPEC]);
  });
});

describe('what changes reach an open board', () => {
  const event = {
    type: 'board_states.changed',
    workspaceId: 'w1',
    projectId: 'p1',
    actorId: 'u1',
  } as const;

  test('its columns and its cards are read again, on that board only', () => {
    expect(staleKeys(event)).toEqual([
      ['board-states', 'w1', 'p1'],
      ['issues', 'w1', 'p1'],
    ]);
    expect(concernsBoard(event, 'p1')).toBe(true);
    expect(concernsBoard(event, 'p2')).toBe(false);
  });
});

describe('an issue back from the Trash', () => {
  const facts = (states: string[]): RestoreFacts => ({
    restorerId: 'u1',
    users: new Set(['u1']),
    liveUsers: new Set(['u1']),
    members: new Set(['u1']),
    labels: new Set(),
    issues: new Set(),
    parentAllowed: false,
    freeSubIssues: new Set(),
    freeDuplicates: new Set(),
    openCycles: new Set(),
    milestones: new Set(),
    states: new Set(states),
    releases: new Set(),
    customers: new Set(),
    threads: new Set(),
    fields: new Map(),
    requestForms: new Set(),
    risks: new Set(),
  });
  const snapshot = {
    version: 1,
    issue: { id: 'i1', created_by: 'u1', state_id: DESIGN },
    comments: [],
    commentMentions: [],
    commentReactions: [],
    attachments: [],
    labels: [],
    watchers: [],
    stars: [],
    blocks: [],
    relations: [],
    customerRequests: [],
    timeEntries: [],
    threadLinks: [],
    pullRequests: [],
    imports: [],
    subIssueIds: [],
    duplicateIds: [],
  } satisfies IssueSnapshot;

  test('keeps its board’s own status while it is there, and loses it once deleted', () => {
    expect(planRestore(snapshot, facts([DESIGN])).issue.state_id).toBe(DESIGN);
    expect(planRestore(snapshot, facts([])).issue.state_id).toBeNull();
  });
});
