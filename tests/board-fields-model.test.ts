import { describe, expect, test } from 'bun:test';
import {
  applyFieldChanges,
  type BoardFieldLike,
  cardFields,
  contracts,
  fieldOptionsInput,
  fieldValueWords,
  forgetPersonInSnapshot,
  type IssueSnapshot,
  isFieldDay,
  isFieldUrl,
  keptFieldValue,
  mergeFieldChanges,
  missingRequired,
  movedFieldOrder,
  parseFieldValue,
  planRestore,
  type RestoreFacts,
  snapshotReferences,
  withOptionIds,
} from '@robis/shared';
import {
  blankDraft,
  createBody,
  draftOf,
  draftProblem,
  updateBody,
} from '@robis/web/features/board/field-form-model.ts';
import { fieldValueText, linkPlace } from '@robis/web/features/issues/field-words.ts';
import { historyLine } from '@robis/web/features/issues/history-lines.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { describeResult } from '@robis/web/lib/bulk-result.ts';
import { concernsBoard, concernsIssue, staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * A board's own fields, without a database: what each kind of value may
 * be, how values change and come back from the Trash, the order and the
 * cards, the settings form, and how each change reads.
 */

const GOLD = '00000000-0000-4000-8000-0000000000a1';
const SILVER = '00000000-0000-4000-8000-0000000000a2';
const ADA = '00000000-0000-4000-8000-0000000000b1';
const BOB = '00000000-0000-4000-8000-0000000000b2';

function field(overrides: Partial<BoardFieldLike> = {}): BoardFieldLike {
  return {
    id: 'f1',
    name: 'Field',
    kind: 'text',
    options: [],
    min: null,
    max: null,
    required: false,
    onCard: false,
    position: 0,
    ...overrides,
  };
}

const tier = field({
  id: 'tier',
  name: 'Tier',
  kind: 'select',
  options: [
    { id: GOLD, name: 'Gold', colour: 'amber' },
    { id: SILVER, name: 'Silver', colour: 'slate' },
  ],
});
const areas = field({ ...tier, id: 'areas', name: 'Areas', kind: 'multi_select' });

const value = (f: BoardFieldLike, raw: unknown) => {
  const parsed = parseFieldValue(f, raw);
  return parsed.ok ? parsed.value : 'refused';
};

describe('what each kind of value may be', () => {
  test('text is trimmed, kept to 500 characters, and empty clears it', () => {
    const text = field();
    expect(value(text, '  Launch ​')).toBe('Launch');
    expect(value(text, '   ')).toBeNull();
    expect(value(text, 'x'.repeat(500))).toHaveLength(500);
    expect(value(text, 'x'.repeat(501))).toBe('refused');
    expect(value(text, 5)).toBe('refused');
  });

  test('a number keeps to its bounds and is never text', () => {
    const size = field({ kind: 'number', min: 0, max: 10 });
    expect(value(size, 2.5)).toBe(2.5);
    expect(value(size, 0)).toBe(0);
    expect(value(size, 10)).toBe(10);
    expect(value(size, -1)).toBe('refused');
    expect(value(size, 10.5)).toBe('refused');
    expect(value(size, '3')).toBe('refused');
    expect(value(size, Number.NaN)).toBe('refused');
    expect(value(field({ kind: 'number' }), -1e9)).toBe(-1e9);
  });

  test('a choice is one of the field’s; several are each once, in its order', () => {
    expect(value(tier, GOLD)).toBe(GOLD);
    expect(value(tier, '')).toBeNull();
    expect(value(tier, ADA)).toBe('refused');
    expect(value(areas, [SILVER, GOLD, SILVER])).toEqual([GOLD, SILVER]);
    expect(value(areas, [])).toBeNull();
    expect(value(areas, [ADA])).toBe('refused');
    expect(value(areas, GOLD)).toBe('refused');
  });

  test('a day is a real one, a person an id, a tick true or nothing', () => {
    const day = field({ kind: 'date' });
    expect(value(day, '2026-12-31')).toBe('2026-12-31');
    expect(value(day, '2026-02-30')).toBe('refused');
    expect(value(day, '1999-01-01')).toBe('refused');
    expect(isFieldDay('2028-02-29')).toBe(true);
    const person = field({ kind: 'person' });
    expect(value(person, ADA.toUpperCase())).toBe(ADA);
    expect(value(person, 'ada')).toBe('refused');
    const tick = field({ kind: 'checkbox' });
    expect(value(tick, true)).toBe(true);
    expect(value(tick, false)).toBeNull();
    expect(value(tick, 'yes')).toBe('refused');
  });

  test('a link opens on the web, nowhere else', () => {
    const link = field({ kind: 'url' });
    expect(value(link, ' https://example.com/a ')).toBe('https://example.com/a');
    expect(value(link, 'javascript:alert(1)')).toBe('refused');
    expect(value(link, 'example.com')).toBe('refused');
    expect(isFieldUrl('http://localhost:3000')).toBe(true);
    expect(isFieldUrl('mailto:ada@example.com')).toBe(false);
  });

  test('null clears any kind', () => {
    for (const kind of ['text', 'number', 'select', 'date', 'checkbox'] as const) {
      expect(value(field({ kind }), null)).toBeNull();
    }
  });
});

describe('values kept from before', () => {
  test('a choice taken off goes, the rest stay', () => {
    const fewer = { ...areas, options: [areas.options[1]!] };
    expect(keptFieldValue(fewer, [GOLD, SILVER])).toEqual([SILVER]);
    expect(keptFieldValue(fewer, [GOLD])).toBeNull();
    expect(keptFieldValue({ ...tier, options: [] }, GOLD)).toBeNull();
  });

  test('a number set before its bounds were tightened stays', () => {
    expect(keptFieldValue(field({ kind: 'number', max: 1 }), 5)).toBe(5);
    expect(keptFieldValue(field({ kind: 'number' }), 'five')).toBeNull();
  });

  test('changes made on the device, and two queued edits as one', () => {
    const values = { a: 'x', b: true };
    expect(applyFieldChanges(values, { a: null, c: 3, b: false })).toEqual({ c: 3 });
    expect(values).toEqual({ a: 'x', b: true });
    expect(mergeFieldChanges({ a: 'x', b: 1 }, { b: null })).toEqual({ a: 'x', b: null });
    expect(mergeFieldChanges(undefined, { a: 'x' })).toEqual({ a: 'x' });
    expect(mergeFieldChanges(undefined, undefined)).toBeUndefined();
  });
});

describe('the board’s fields in order', () => {
  const fields = [
    field({ id: 'b', name: 'B', position: 1, onCard: true }),
    field({ id: 'a', name: 'A', position: 0, onCard: true }),
    field({ id: 'c', name: 'C', position: 2, onCard: true, required: true }),
  ];

  test('cards show the first two chosen', () => {
    expect(cardFields(fields).map((f) => f.id)).toEqual(['a', 'b']);
  });

  test('moving one swaps it with its neighbour, never past an end', () => {
    expect(movedFieldOrder(fields, 'b', 1)).toEqual(['a', 'c', 'b']);
    expect(movedFieldOrder(fields, 'a', -1)).toBeNull();
    expect(movedFieldOrder(fields, 'gone', 1)).toBeNull();
  });

  test('a required field without a value is named', () => {
    expect(missingRequired(fields, {}).map((f) => f.id)).toEqual(['c']);
    expect(missingRequired(fields, { c: 'done' })).toEqual([]);
  });
});

describe('a field’s choices', () => {
  test('each name once whatever its case, at most fifty', () => {
    expect(
      fieldOptionsInput.safeParse([
        { name: 'Gold', colour: 'amber' },
        { name: 'gold', colour: 'sky' },
      ]).success,
    ).toBe(false);
    const many = Array.from({ length: 51 }, (_, i) => ({ name: `C${i}`, colour: 'sky' }));
    expect(fieldOptionsInput.safeParse(many).success).toBe(false);
  });

  test('ids kept for choices the field had, new ones given one, strangers refused', () => {
    let n = 0;
    const next = () => `new-${++n}`;
    expect(
      withOptionIds(
        [
          { id: GOLD, name: 'Gold', colour: 'amber' },
          { name: 'Bronze', colour: 'rose' },
        ],
        tier.options,
        next,
      ),
    ).toEqual([
      { id: GOLD, name: 'Gold', colour: 'amber' },
      { id: 'new-1', name: 'Bronze', colour: 'rose' },
    ]);
    expect(withOptionIds([{ id: ADA, name: 'X', colour: 'sky' }], tier.options, next)).toBeNull();
  });
});

describe('a value in words', () => {
  const names = new Map([[ADA, 'Ada Lovelace']]);

  test('as history keeps it: choices, numbers and days only', () => {
    expect(fieldValueWords(tier, GOLD)).toBe('Gold');
    expect(fieldValueWords(areas, [GOLD, SILVER])).toBe('Gold, Silver');
    expect(fieldValueWords(field({ kind: 'number' }), 3)).toBe('3');
    expect(fieldValueWords(field({ kind: 'url' }), 'https://example.com')).toBeNull();
    expect(fieldValueWords(field({ kind: 'person' }), ADA)).toBeNull();
  });

  test('as a card shows it', () => {
    expect(fieldValueText(field({ kind: 'person' }), ADA, names)).toBe('Ada Lovelace');
    expect(fieldValueText(field({ kind: 'person' }), BOB, names)).toBe('Someone no longer here');
    expect(fieldValueText(field({ kind: 'checkbox' }), true, names)).toBe('Yes');
    expect(fieldValueText(field({ kind: 'date' }), '2026-12-26', names)).toBe('26 Dec 2026');
    expect(fieldValueText(field({ kind: 'url' }), 'https://www.example.com/a', names)).toBe(
      'example.com',
    );
    expect(fieldValueText(tier, GOLD, names, 'es')).toBe('Gold');
    expect(fieldValueText(tier, undefined, names)).toBeNull();
    expect(linkPlace('not a link')).toBe('not a link');
  });
});

describe('the settings form', () => {
  test('a name is needed, bounds must read as numbers in order, choices named', () => {
    expect(draftProblem(blankDraft())).toBe('name');
    const number = { ...blankDraft(), name: 'Size', kind: 'number' as const };
    expect(draftProblem({ ...number, min: '5', max: '1' })).toBe('bounds');
    expect(draftProblem({ ...number, min: 'x' })).toBe('bounds');
    expect(draftProblem({ ...number, min: '1', max: '5' })).toBeNull();
    const choice = { ...blankDraft(), name: 'Tier', kind: 'select' as const };
    expect(draftProblem({ ...choice, options: [{ name: ' ', colour: 'sky' }] })).toBe('choiceName');
  });

  test('a new field sends every setting; a change only what changed', () => {
    const draft = { ...blankDraft(), name: ' Size ', kind: 'number' as const, min: '0', max: '' };
    expect(createBody(draft)).toEqual({
      kind: 'number',
      name: 'Size',
      description: null,
      options: [],
      min: 0,
      max: null,
      required: false,
      onCard: false,
    });
    const kept = {
      name: 'Tier',
      kind: 'select' as const,
      description: null,
      options: tier.options,
      min: null,
      max: null,
      required: false,
      onCard: false,
    };
    expect(updateBody(kept, draftOf(kept))).toEqual({});
    const changed = { ...draftOf(kept), required: true, name: 'Level' };
    expect(updateBody(kept, changed)).toEqual({ name: 'Level', required: true });
  });

  test('the API takes what the form sends', () => {
    const body = createBody({
      ...blankDraft(),
      name: 'Tier',
      kind: 'select',
      options: [{ name: 'Gold', colour: 'amber' }],
    });
    expect(contracts['boardFields.create'].body.safeParse(body).success).toBe(true);
    expect(
      contracts['boardFields.create'].body.safeParse({ name: 'S', kind: 'number', min: 5, max: 1 })
        .success,
    ).toBe(false);
  });
});

describe('the issue update', () => {
  test('takes values by field id, null to clear, at most twenty five', () => {
    const schema = contracts['issues.update'].body;
    expect(schema.safeParse({ fields: { [GOLD]: 'x', [SILVER]: null } }).success).toBe(true);
    expect(schema.safeParse({ fields: { 'not-an-id': 'x' } }).success).toBe(false);
    const many = Object.fromEntries(
      Array.from({ length: 26 }, (_, i) => [
        `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
        'x',
      ]),
    );
    expect(schema.safeParse({ fields: many }).success).toBe(false);
  });
});

describe('how each change reads', () => {
  test('on the issue’s history', () => {
    const base = { from: null, to: null, fields: [] };
    expect(
      historyLine({
        ...base,
        eventType: 'issue.field_set',
        field: 'Tier',
        fieldKind: 'select',
        value: 'Gold',
      }),
    ).toBe('set Tier to Gold');
    expect(
      historyLine({ ...base, eventType: 'issue.field_set', field: 'Note', fieldKind: 'text' }),
    ).toBe('changed Note');
    expect(
      historyLine({
        ...base,
        eventType: 'issue.field_set',
        field: 'Signed',
        fieldKind: 'checkbox',
      }),
    ).toBe('ticked Signed');
    expect(historyLine({ ...base, eventType: 'issue.field_cleared', field: 'Tier' })).toBe(
      'cleared Tier',
    );
    expect(historyLine({ ...base, eventType: 'issue.field_set' })).toBe('changed the issue');
  });

  test('on the audit trail', () => {
    expect(describeEvent('board_field.created', { name: 'Tier' })).toBe('added the field Tier');
    expect(describeEvent('board_field.updated', { name: 'Level', from: 'Tier' })).toBe(
      'renamed the field Tier to Level',
    );
    expect(describeEvent('issue.field_set', { key: 'WEB-4', field: 'Tier' })).toContain(
      'set Tier on',
    );
  });

  test('a bulk move left alone for a required field says so', () => {
    expect(
      describeResult({ changed: [], skipped: [{ id: 'i1', reason: 'field_required' }] }),
    ).toContain('with a required field empty');
  });

  test('the board and the issue read their fields again', () => {
    const event = {
      type: 'board_fields.changed' as const,
      workspaceId: 'w1',
      projectId: 'p1',
      actorId: 'u1',
    };
    expect(staleKeys(event)).toEqual([
      ['board-fields', 'w1', 'p1'],
      ['issues', 'w1', 'p1'],
    ]);
    expect(concernsBoard(event, 'p1')).toBe(true);
    expect(concernsBoard(event, 'p2')).toBe(false);
    expect(concernsIssue(event, 'i1')).toBe(true);
  });
});

describe('values in the Trash', () => {
  const ISSUE = '00000000-0000-4000-8000-0000000000c1';
  const NOTE = '00000000-0000-4000-8000-0000000000d1';
  const REVIEWER = '00000000-0000-4000-8000-0000000000d2';
  const GONE = '00000000-0000-4000-8000-0000000000d3';

  function snapshot(): IssueSnapshot {
    return {
      version: 1,
      issue: { id: ISSUE, project_id: 'p1', created_by: ADA },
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
      fieldValues: [
        { issue_id: ISSUE, field_id: NOTE, value: 'Launch' },
        { issue_id: ISSUE, field_id: REVIEWER, value: BOB },
        { issue_id: ISSUE, field_id: 'tier', value: [GOLD, SILVER] },
        { issue_id: ISSUE, field_id: GONE, value: 'x' },
      ],
      subIssueIds: [],
      duplicateIds: [],
    };
  }

  function facts(members: string[]): RestoreFacts {
    return {
      restorerId: ADA,
      users: new Set([ADA, BOB]),
      liveUsers: new Set([ADA, BOB]),
      members: new Set(members),
      labels: new Set(),
      issues: new Set(),
      parentAllowed: false,
      freeSubIssues: new Set(),
      freeDuplicates: new Set(),
      openCycles: new Set(),
      milestones: new Set(),
      states: new Set(),
      releases: new Set(),
      customers: new Set(),
      threads: new Set(),
      requestForms: new Set(),
      risks: new Set(),
      fields: new Map([
        [NOTE, field({ id: NOTE })],
        [REVIEWER, field({ id: REVIEWER, kind: 'person' })],
        ['tier', { ...areas, id: 'tier', options: [tier.options[1]!] }],
      ]),
    };
  }

  test('its fields and the people they name are asked about', () => {
    const refs = snapshotReferences(snapshot());
    expect(refs.fields.sort()).toEqual([NOTE, REVIEWER, 'tier', GONE].sort());
    expect(refs.users).toContain(BOB);
  });

  test('values come back for fields still there, as each is now', () => {
    const back = planRestore(snapshot(), facts([ADA, BOB])).lists.fieldValues;
    expect(back.map((row) => [row.field_id, row.value])).toEqual([
      [NOTE, 'Launch'],
      [REVIEWER, BOB],
      ['tier', [SILVER]],
    ]);
  });

  test('a person no longer a member is left out', () => {
    const back = planRestore(snapshot(), facts([ADA])).lists.fieldValues;
    expect(back.map((row) => row.field_id)).not.toContain(REVIEWER);
  });

  test('a copy taken before boards had fields brings none', () => {
    const { fieldValues: _none, ...old } = snapshot();
    expect(planRestore(old, facts([ADA])).lists.fieldValues).toEqual([]);
  });

  test('a deleted account leaves the person fields naming it', () => {
    const forgotten = forgetPersonInSnapshot(snapshot(), BOB);
    expect(forgotten.fieldValues?.map((row) => row.field_id)).not.toContain(REVIEWER);
    expect(forgotten.fieldValues).toHaveLength(3);
  });
});
