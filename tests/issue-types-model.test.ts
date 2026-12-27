import { describe, expect, test } from 'bun:test';
import { typeFromLabels } from '@robis/api/imports-linear';
import {
  boardTakesType,
  contracts,
  DEFAULT_ISSUE_TYPES,
  defaultTypesFor,
  fieldAppliesTo,
  fieldsForType,
  fromTypeTemplate,
  ISSUE_TYPES_KEPT_MAX,
  ISSUE_TYPES_MAX,
  type IssuePriority,
  movedTypeOrder,
  NO_TYPE,
  orderedTypeIds,
  pickableTypes,
  roomForTypes,
  typeNamed,
  typeRefusal,
  typesInOrder,
} from '@robis/shared';
import { SyncError, withoutGoneState } from '@robis/sync';
import {
  blankDraft,
  createBody,
  draftOf,
  updateBody,
  withType,
} from '@robis/web/features/board/field-form-model.ts';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { filterFromParams, filterToQuery, matchesFilter } from '@robis/web/lib/board-filter.ts';
import { describeResult } from '@robis/web/lib/bulk-result.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Issue types without a database: the starting three, matching a name from
 * an import, which types a board offers and an issue may take, which of a
 * board's fields apply to a type, the order, the room left, a type's
 * starting template, and how each change reads and travels.
 */

const TASK = '00000000-0000-4000-8000-000000000001';
const BUG = '00000000-0000-4000-8000-000000000002';
const FEATURE = '00000000-0000-4000-8000-000000000003';
const OLD = '00000000-0000-4000-8000-000000000004';

const types = [
  { id: BUG, name: 'Bug', archived: false, position: 1 },
  { id: TASK, name: 'Task', archived: false, position: 0 },
  { id: OLD, name: 'Chore', archived: true, position: 3 },
  { id: FEATURE, name: 'Feature', archived: false, position: 2 },
];

describe('the starting types', () => {
  test('are Task, Bug and Feature, in either language', () => {
    expect(defaultTypesFor('en').map((t) => t.name)).toEqual(['Task', 'Bug', 'Feature']);
    expect(defaultTypesFor('es').map((t) => t.name)).toEqual(['Tarea', 'Error', 'Función']);
    expect(defaultTypesFor().map((t) => t.position)).toEqual([0, 1, 2]);
    expect(DEFAULT_ISSUE_TYPES.map((t) => t.icon)).toEqual(['check', 'bug', 'sparkle']);
  });
});

describe('a type named from elsewhere', () => {
  test('matches whatever its case, and a starting type in the other language', () => {
    expect(typeNamed(types, ' bug ')?.id).toBe(BUG);
    expect(typeNamed(types, 'CHORE')?.id).toBe(OLD);
    const spanish = [{ id: BUG, name: 'Error' }];
    expect(typeNamed(spanish, 'Bug')?.id).toBe(BUG);
    expect(typeNamed(types, 'Story')).toBeUndefined();
    expect(typeNamed(types, '   ')).toBeUndefined();
  });
});

describe('which types an issue may take', () => {
  test('in their order; a board naming none takes every type in use', () => {
    expect(typesInOrder(types).map((t) => t.name)).toEqual(['Task', 'Bug', 'Feature', 'Chore']);
    expect(boardTakesType([], BUG)).toBe(true);
    expect(boardTakesType([TASK], BUG)).toBe(false);
    expect(pickableTypes(types, []).map((t) => t.id)).toEqual([TASK, BUG, FEATURE]);
    expect(pickableTypes(types, [BUG, FEATURE]).map((t) => t.id)).toEqual([BUG, FEATURE]);
  });

  test('an issue’s own type stays listed, even archived or not the board’s', () => {
    expect(pickableTypes(types, [BUG], OLD).map((t) => t.id)).toEqual([BUG, OLD]);
    expect(pickableTypes(types, [BUG], TASK).map((t) => t.id)).toEqual([TASK, BUG]);
  });

  test('a type is refused when unknown, archived or not the board’s', () => {
    expect(typeRefusal(undefined, [])).toBe('unknown');
    expect(typeRefusal(types[2], [])).toBe('archived');
    expect(typeRefusal(types[0], [TASK])).toBe('not_on_board');
    expect(typeRefusal(types[0], [BUG])).toBeNull();
    expect(typeRefusal(types[0], [])).toBeNull();
  });
});

describe('which of a board’s fields apply', () => {
  const fields = [
    { name: 'Steps', typeIds: [BUG] },
    { name: 'Notes', typeIds: [] },
    { name: 'Goal' },
    { name: 'Size', typeIds: [FEATURE, TASK] },
  ];

  test('a field naming no types applies to every issue; an untyped issue sees them all', () => {
    expect(fieldsForType(fields, BUG).map((f) => f.name)).toEqual(['Steps', 'Notes', 'Goal']);
    expect(fieldsForType(fields, TASK).map((f) => f.name)).toEqual(['Notes', 'Goal', 'Size']);
    expect(fieldsForType(fields, null)).toEqual(fields);
    expect(fieldAppliesTo({ typeIds: [BUG] }, undefined)).toBe(true);
    expect(fieldAppliesTo({ typeIds: [BUG] }, FEATURE)).toBe(false);
  });

  test('the field form sends its types only when it names some, and only when changed', () => {
    const draft = withType(withType(blankDraft(), BUG, true), TASK, true);
    expect(draft.typeIds).toEqual([BUG, TASK]);
    expect(createBody({ ...draft, name: 'Steps' }).typeIds).toEqual([BUG, TASK]);
    expect('typeIds' in createBody({ ...blankDraft(), name: 'Any' })).toBe(false);
    expect(withType(draft, BUG, false).typeIds).toEqual([TASK]);

    const field = {
      name: 'Steps',
      kind: 'text' as const,
      description: null,
      options: [],
      min: null,
      max: null,
      required: false,
      onCard: false,
      typeIds: [TASK, BUG],
    };
    expect(draftOf(field).typeIds).toEqual([TASK, BUG]);
    expect(updateBody(field, { ...draftOf(field), typeIds: [BUG, TASK] })).toEqual({});
    expect(updateBody(field, { ...draftOf(field), typeIds: [] })).toEqual({ typeIds: [] });
  });
});

describe('the order and the room left', () => {
  test('an order must name every type once and nothing else', () => {
    const known = [TASK, BUG, OLD];
    expect(orderedTypeIds([BUG, TASK, OLD], known)).toEqual([BUG, TASK, OLD]);
    expect(orderedTypeIds([BUG.toUpperCase(), TASK, OLD], known)).toEqual([BUG, TASK, OLD]);
    expect(orderedTypeIds([BUG, TASK], known)).toBeNull();
    expect(orderedTypeIds([BUG, BUG, TASK], known)).toBeNull();
    expect(orderedTypeIds([BUG, TASK, FEATURE], known)).toBeNull();
  });

  test('moving a type swaps it with its neighbour in use; archived ones stay last', () => {
    expect(movedTypeOrder(types, BUG, -1)).toEqual([BUG, TASK, FEATURE, OLD]);
    expect(movedTypeOrder(types, BUG, 1)).toEqual([TASK, FEATURE, BUG, OLD]);
    expect(movedTypeOrder(types, TASK, -1)).toEqual([TASK, BUG, FEATURE, OLD]);
    expect(movedTypeOrder(types, OLD, -1)).toEqual([TASK, BUG, FEATURE, OLD]);
  });

  test('an import makes new types only below both limits', () => {
    expect(roomForTypes(3, 3)).toBe(ISSUE_TYPES_MAX - 3);
    expect(roomForTypes(ISSUE_TYPES_MAX, ISSUE_TYPES_MAX)).toBe(0);
    expect(roomForTypes(5, ISSUE_TYPES_KEPT_MAX - 2)).toBe(2);
    expect(roomForTypes(ISSUE_TYPES_MAX + 1, 30)).toBe(0);
  });
});

describe('a type’s starting template', () => {
  type Input = { title: string; priority: IssuePriority; description?: string };
  const start = { description: 'Steps to see it:', priority: 'HIGH' as const };
  const plain: Input = { title: 'Crash', priority: 'NONE' };

  test('fills what the person left empty and keeps what they gave', () => {
    expect(fromTypeTemplate(plain, start)).toEqual({
      title: 'Crash',
      priority: 'HIGH',
      description: 'Steps to see it:',
    });
    const given: Input = { title: 'Crash', priority: 'LOW', description: 'It fell over' };
    expect(fromTypeTemplate(given, start)).toEqual(given);
    expect(fromTypeTemplate(plain, null)).toBe(plain);
    expect(
      fromTypeTemplate(plain, { description: null, priority: 'NONE' }).description,
    ).toBeUndefined();
  });
});

describe('what the API takes', () => {
  test('a type on a new issue and an edit, and none to clear it', () => {
    expect(contracts['issues.update'].body.safeParse({ typeId: BUG }).success).toBe(true);
    expect(contracts['issues.update'].body.safeParse({ typeId: null }).success).toBe(true);
    expect(contracts['issues.update'].body.safeParse({ typeId: 'bug' }).success).toBe(false);
    expect(contracts['issues.create'].body.safeParse({ title: 'A', typeId: BUG }).success).toBe(
      true,
    );
  });

  test('a type only from the fixed icons and the label colours, with a short name', () => {
    const body = contracts['issueTypes.create'].body;
    expect(body.safeParse({ name: 'Spike', icon: 'flask', colour: 'amber' }).success).toBe(true);
    expect(body.safeParse({ name: 'Spike', icon: 'dragon', colour: 'amber' }).success).toBe(false);
    expect(body.safeParse({ name: 'Spike', icon: 'flask', colour: 'red' }).success).toBe(false);
    expect(body.safeParse({ name: 'x'.repeat(41), icon: 'flask', colour: 'sky' }).success).toBe(
      false,
    );
    expect(contracts['issueTypes.update'].body.safeParse({ archived: true }).success).toBe(true);
  });

  test('a bulk change of type, and a board’s list of types', () => {
    const bulk = contracts['issues.bulk'].body;
    expect(
      bulk.safeParse({ issueIds: [TASK], change: { kind: 'type', typeId: BUG } }).success,
    ).toBe(true);
    expect(
      bulk.safeParse({ issueIds: [TASK], change: { kind: 'type', typeId: null } }).success,
    ).toBe(true);
    const board = contracts['issueTypes.forBoard'].body;
    expect(board.safeParse({ typeIds: [] }).success).toBe(true);
    expect(board.safeParse({ typeIds: [BUG, BUG] }).success).toBe(false);
  });
});

describe('filtering by type', () => {
  test('a type or none comes through the address; anything else is dropped', () => {
    const read = (query: string) => filterFromParams(new URLSearchParams(query));
    expect(read(`type=${BUG}`)).toEqual({ type: BUG });
    expect(read(`type=${NO_TYPE}`)).toEqual({ type: NO_TYPE });
    expect(read('type=bug')).toEqual({});
    expect(filterToQuery({ type: NO_TYPE })).toBe('type=none');
  });

  test('a card matches its own type, and none matches a card with no type', () => {
    const card = { status: 'TODO' as const, priority: 'NONE' as const, assigneeId: null };
    expect(matchesFilter({ ...card, typeId: BUG }, { type: BUG })).toBe(true);
    expect(matchesFilter({ ...card, typeId: TASK }, { type: BUG })).toBe(false);
    expect(matchesFilter({ ...card, typeId: null }, { type: NO_TYPE })).toBe(true);
    expect(matchesFilter(card, { type: NO_TYPE })).toBe(true);
    expect(matchesFilter({ ...card, typeId: BUG }, { type: NO_TYPE })).toBe(false);
  });
});

describe('how each change reads', () => {
  const base = { eventType: 'issue.updated', from: null, to: null, fields: ['typeId'] };

  test('on the issue’s history', () => {
    expect(historyLine({ ...base, type: 'Bug', fromType: 'Task' })).toBe(
      'changed the type from Task to Bug',
    );
    expect(historyLine({ ...base, type: 'Bug', fromType: null })).toBe('set the type to Bug');
    expect(historyLine({ ...base, type: null, fromType: 'Bug' })).toBe('took off the type Bug');
    expect(historyLine({ ...base, type: 'Error', fromType: null }, 'es')).not.toBe(
      historyLine({ ...base, type: 'Error', fromType: null }),
    );
  });

  test('on the audit trail', () => {
    expect(describeEvent('issue_type.started', {})).toBe('added the starting issue types');
    expect(describeEvent('issue_type.created', { name: 'Spike' })).toBe(
      'added the issue type Spike',
    );
    expect(describeEvent('issue_type.updated', { name: 'Defect', from: 'Bug' })).toBe(
      'renamed the issue type Bug to Defect',
    );
    expect(describeEvent('issue_type.updated', { name: 'Bug', from: 'Bug' })).toBe(
      'changed the issue type Bug',
    );
    expect(describeEvent('issue_type.archived', { name: 'Chore' })).toBe(
      'archived the issue type Chore',
    );
    expect(describeEvent('issue_type.restored', { name: 'Chore' })).toBe(
      'put back the issue type Chore',
    );
    expect(describeEvent('project.issue_types_set', { name: 'Web App' })).toContain('Web App');
  });

  test('when a bulk change skips an issue on a board without the type', () => {
    expect(
      describeResult({ changed: [], skipped: [{ id: 'i1', reason: 'type_not_on_board' }] }),
    ).toContain('doesn’t use that type');
  });
});

describe('how a change travels', () => {
  test('every screen reads the types and the boards again', () => {
    expect(staleKeys({ type: 'issue_types.changed', workspaceId: 'w1', actorId: 'u1' })).toEqual([
      ['issue-types', 'w1'],
      ['projects', 'w1'],
    ]);
  });

  test('an offline edit whose type went is sent again without it', () => {
    const edit = {
      id: 'm1',
      kind: 'issue.update' as const,
      issueId: 'i1',
      input: { title: 'Renamed offline', typeId: BUG },
      queuedAt: 0,
      attempts: 0,
    };
    const rest = withoutGoneState(edit as never, new SyncError('gone', 400, 'bad_type'));
    expect((rest as unknown as { input: Record<string, unknown> }).input).toEqual({
      title: 'Renamed offline',
    });

    const filed = {
      id: 'm2',
      kind: 'issue.create' as const,
      input: { projectId: 'p1', title: 'Filed offline', typeId: BUG },
      queuedAt: 0,
      attempts: 0,
    };
    const plain = withoutGoneState(filed as never, new SyncError('gone', 400, 'bad_type'));
    expect((plain as unknown as { input: Record<string, unknown> }).input).toEqual({
      projectId: 'p1',
      title: 'Filed offline',
    });
    expect(withoutGoneState(filed as never, new SyncError('gone', 400, 'bad_state'))).toBeNull();
  });
});

describe('a type from another tracker', () => {
  test('a Linear issue labelled Bug or Feature takes that type', () => {
    expect(typeFromLabels([{ name: 'ui' }, { name: ' BUG ' }])).toBe('Bug');
    expect(typeFromLabels([{ name: 'feature' }, { name: 'bug' }])).toBe('Feature');
    expect(typeFromLabels([{ name: 'ui' }])).toBeNull();
  });
});
