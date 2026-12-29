import { describe, expect, test } from 'bun:test';
import {
  assigneeSeqs,
  type BoardReplay,
  boardView,
  type RewindEvent,
  replayBoard,
  unknownColumns,
  withLaterColumns,
} from '@robis/shared';

/**
 * Rewind's replay (R2): a board at a past moment from its audit events
 * alone. A seeded history, from before values were recorded (R1) and
 * after, with the board worked out by hand at ten moments: which issues
 * were there, under which title, in which column, and what was known of
 * their fields. A field the trail never recorded is left out, not guessed.
 */

const BOARD = 'b0000000-0000-4000-8000-000000000001';
const OTHER_BOARD = 'b0000000-0000-4000-8000-000000000002';
const A = '10000000-0000-4000-8000-00000000000a';
const B = '10000000-0000-4000-8000-00000000000b';
const C = '10000000-0000-4000-8000-00000000000c';
const D = '10000000-0000-4000-8000-00000000000d';
const STATE = '50000000-0000-4000-8000-000000000001';

const time = (day: number, hour: number) => new Date(Date.UTC(2027, 0, day, hour)).toISOString();

const issueEvent = (
  seq: number,
  at: string,
  entityId: string,
  eventType: string,
  payload: Record<string, unknown>,
): RewindEvent => ({ seq, at, entityType: 'issue', entityId, eventType, payload });

/** What C was filed with, once values are recorded. */
const FILED_C = {
  status: 'TODO',
  stateId: null,
  priority: 'HIGH',
  delegateId: null,
  dueOn: '2027-01-10',
  estimateMinutes: null,
  estimatePoints: 3,
  cycleId: null,
  milestoneId: null,
  releaseId: null,
  parentId: null,
  typeId: null,
  position: 'a0',
};

const HISTORY: RewindEvent[] = [
  // Before values were recorded: names and columns only.
  issueEvent(1, time(1, 9), A, 'issue.created', { key: 'WEB-1', title: 'Login' }),
  issueEvent(2, time(1, 10), B, 'issue.created', { key: 'WEB-2', title: 'Docs' }),
  issueEvent(3, time(1, 11), A, 'issue.status_changed', {
    key: 'WEB-1',
    title: 'Login',
    fields: ['status'],
    from: 'TODO',
    to: 'IN_PROGRESS',
  }),
  issueEvent(4, time(1, 12), A, 'issue.labels_changed', { labels: ['Bug'], added: ['Bug'] }),
  // Another board's own event: not this board's business.
  {
    seq: 5,
    at: time(2, 9),
    entityType: 'project',
    entityId: OTHER_BOARD,
    eventType: 'project.updated',
    payload: { leftTriage: 3 },
  },
  // From here on, values (R1).
  issueEvent(6, time(2, 10), C, 'issue.created', {
    key: 'WEB-3',
    title: 'Pricing page',
    projectId: BOARD,
    values: FILED_C,
    personal: ['assigneeId'],
  }),
  issueEvent(7, time(2, 11), B, 'issue.updated', {
    key: 'WEB-2',
    title: 'Docs',
    fields: ['priority'],
    values: { priority: 'LOW' },
  }),
  // A title edit: the event names the title it had, its values the new one.
  issueEvent(8, time(2, 12), A, 'issue.updated', {
    key: 'WEB-1',
    title: 'Login',
    fields: ['title'],
    values: { title: 'Sign in' },
  }),
  issueEvent(9, time(3, 9), C, 'issue.status_changed', {
    key: 'WEB-3',
    title: 'Pricing page',
    fields: ['status'],
    from: 'TODO',
    to: 'DONE',
    values: { status: 'DONE', stateId: null },
  }),
  issueEvent(10, time(3, 10), C, 'issue.updated', {
    key: 'WEB-3',
    title: 'Pricing page',
    fields: ['assigneeId'],
    values: { assigneeId: null },
  }),
  issueEvent(11, time(3, 11), B, 'issue.deleted', {
    key: 'WEB-2',
    title: 'Docs',
    projectId: BOARD,
  }),
  issueEvent(12, time(3, 12), D, 'issue.created', {
    key: 'WEB-4',
    title: 'Suggested',
    projectId: BOARD,
    triage: true,
    values: { ...FILED_C, priority: 'NONE', dueOn: null, estimatePoints: null, position: 'a1' },
  }),
  {
    seq: 13,
    at: time(4, 9),
    entityType: 'project',
    entityId: BOARD,
    eventType: 'project.updated',
    payload: { key: 'WEB', name: 'Web', fields: ['triageEnabled'], leftTriage: 1 },
  },
  issueEvent(14, time(4, 10), B, 'issue.restored', { key: 'WEB-2', title: 'Docs' }),
  issueEvent(15, time(4, 11), A, 'issue.updated', {
    key: 'WEB-1',
    title: 'Sign in',
    fields: ['stateId'],
    values: { stateId: STATE },
  }),
  {
    seq: 16,
    at: time(4, 12),
    entityType: 'project',
    entityId: BOARD,
    eventType: 'board_state.deleted',
    payload: { stateId: STATE, name: 'Waiting', category: 'IN_PROGRESS', issues: 1 },
  },
];

const at = (seq: number) => replayBoard({ boardId: BOARD, events: HISTORY, until: { seq } });

/** Each issue as [key, title, gone, in triage, values]: the hand-worked answer. */
const summary = (replay: BoardReplay): unknown[][] =>
  replay.issues.map((issue) => [issue.key, issue.title, issue.gone, issue.inTriage, issue.values]);

const FILED_C_STATE = { ...FILED_C, assigneeId: { seq: 6 }, labels: [] };

describe('a board at ten moments', () => {
  test('1. one issue, its name known and nothing else', () => {
    expect(summary(at(1))).toEqual([['WEB-1', 'Login', false, false, {}]]);
    expect(at(1).knownFrom).toEqual({});
  });

  test('3. a move: the column it went to is known', () => {
    expect(summary(at(3))).toEqual([
      ['WEB-1', 'Login', false, false, { status: 'IN_PROGRESS' }],
      ['WEB-2', 'Docs', false, false, {}],
    ]);
    expect(at(3).knownFrom).toEqual({ status: time(1, 11) });
  });

  test('4. labels, named as they were, from their first change', () => {
    expect(summary(at(4))[0]).toEqual([
      'WEB-1',
      'Login',
      false,
      false,
      { status: 'IN_PROGRESS', labels: ['Bug'] },
    ]);
    expect(at(4).knownFrom).toEqual({ status: time(1, 11), labels: time(1, 12) });
  });

  test('6. another board’s event changes nothing; a new issue carries every value', () => {
    expect(at(5).issues).toEqual(at(4).issues);
    expect(summary(at(6))[2]).toEqual(['WEB-3', 'Pricing page', false, false, FILED_C_STATE]);
    // The person given it is the event that named them, never their id.
    expect(JSON.stringify(at(6))).not.toContain('assignee":"');
    expect(at(6).knownFrom.priority).toBe(time(2, 10));
    expect(at(6).knownFrom.assigneeId).toBe(time(2, 10));
  });

  test('7. a value known for an old issue whose column is still not', () => {
    expect(summary(at(7))[1]).toEqual(['WEB-2', 'Docs', false, false, { priority: 'LOW' }]);
  });

  test('8. a title edit shows the new title', () => {
    expect(at(7).issues[0]?.title).toBe('Login');
    expect(at(8).issues[0]?.title).toBe('Sign in');
  });

  test('10. done, and given to nobody', () => {
    expect(summary(at(10))[2]).toEqual([
      'WEB-3',
      'Pricing page',
      false,
      false,
      { ...FILED_C_STATE, status: 'DONE', assigneeId: null },
    ]);
  });

  test('11. deleted: still in the replay, marked gone', () => {
    expect(summary(at(11))[1]).toEqual(['WEB-2', 'Docs', true, false, { priority: 'LOW' }]);
  });

  test('13. waiting in triage, then on the board once triage is turned off', () => {
    expect(at(12).issues[3]).toMatchObject({ key: 'WEB-4', inTriage: true });
    expect(at(13).issues[3]).toMatchObject({ key: 'WEB-4', inTriage: false });
  });

  test('16. restored, and a removed status puts its issue in the category’s own', () => {
    const before = at(15);
    expect(before.issues[1]?.gone).toBe(false);
    expect(before.issues[0]?.values.stateId).toBe(STATE);
    expect(summary(at(16))[0]).toEqual([
      'WEB-1',
      'Sign in',
      false,
      false,
      { status: 'IN_PROGRESS', labels: ['Bug'], stateId: null },
    ]);
  });
});

describe('where a replay starts and stops', () => {
  test('a moment stops it as a sequence number does', () => {
    const byTime = replayBoard({ boardId: BOARD, events: HISTORY, until: { at: time(3, 10) } });
    expect(byTime.issues).toEqual(at(10).issues);
    expect(byTime.throughSeq).toBe(10);
  });

  test('going on from an earlier state gives the same board as replaying from the first event', () => {
    for (const middle of [0, 4, 6, 11, 13]) {
      const from = at(middle);
      for (const end of [middle, 12, 16]) {
        if (end < middle) continue;
        const onward = replayBoard({ boardId: BOARD, events: HISTORY, from, until: { seq: end } });
        expect(onward).toEqual(at(end));
      }
    }
  });

  test('neither the events nor the state it went on from are changed', () => {
    const from = at(6);
    const copy = structuredClone(from);
    const events = structuredClone(HISTORY);
    replayBoard({ boardId: BOARD, events, from });
    expect(from).toEqual(copy);
    expect(events).toEqual(HISTORY);
  });

  test('a payload that is not JSON says nothing, and the replay goes on', () => {
    const odd: RewindEvent = {
      seq: 17,
      at: time(5, 9),
      entityType: 'issue',
      entityId: A,
      eventType: 'issue.updated',
      payload: '{not json',
    };
    expect(replayBoard({ boardId: BOARD, events: [...HISTORY, odd] }).issues).toEqual(
      at(16).issues,
    );
  });
});

describe('what a reader sees', () => {
  test('a column not known yet is read from the issue’s next move', () => {
    const replay = at(7);
    expect(unknownColumns(replay)).toEqual([B]);
    const later = issueEvent(30, time(9, 9), B, 'issue.status_changed', {
      from: 'IN_REVIEW',
      to: 'DONE',
    });
    expect(withLaterColumns(replay, [later]).issues[1]?.values.status).toBe('IN_REVIEW');
    // A decline says nothing of where it was: still unknown.
    const declined = issueEvent(30, time(9, 9), B, 'issue.triage_declined', {});
    expect(withLaterColumns(replay, [declined]).issues[1]?.values.status).toBeUndefined();
  });

  test('the person given an issue, or a former member once erased; deleted issues left out', () => {
    const replay = at(11);
    expect(assigneeSeqs(at(6))).toEqual([6]);
    const named = boardView(at(6), new Map([[6, 'u-1']]));
    expect(named.issues.find((issue) => issue.key === 'WEB-3')?.assignee).toEqual({
      kind: 'person',
      id: 'u-1',
    });
    const erased = boardView(at(6), new Map([[6, null]]));
    expect(erased.issues.find((issue) => issue.key === 'WEB-3')?.assignee).toEqual({
      kind: 'former',
    });
    const view = boardView(replay, new Map());
    expect(view.issues.map((issue) => issue.key)).toEqual(['WEB-1', 'WEB-3']);
    expect(view.issues[0]?.assignee).toBeUndefined();
    expect(view.issues[1]?.assignee).toBeNull();
  });

  test('titles and columns are known from the first event; the rest from when recorded', () => {
    const { knownFrom } = boardView(at(16), new Map());
    expect(knownFrom.title).toBe(time(1, 9));
    expect(knownFrom.status).toBe(time(1, 9));
    expect(knownFrom.labels).toBe(time(1, 12));
    expect(knownFrom.priority).toBe(time(2, 10));
  });
});
