import { describe, expect, test } from 'bun:test';
import {
  clampDays,
  dueDays,
  fromDraft,
  lanesOf,
  notReadyReason,
  type PlanTask,
  patchTask,
  redrafted,
  schedule,
  toCreateBody,
  withoutTask,
  withTask,
  withWait,
} from '@robis/web/lib/plan-model.ts';

/** The plan the review step edits: its schedule, its edits, and what it files. */

const task = (key: string, over: Partial<PlanTask> = {}): PlanTask => ({
  key,
  title: key.toUpperCase(),
  role: 'backend',
  days: 1,
  assigneeId: null,
  waitsFor: [],
  because: {},
  extra: false,
  ...over,
});

describe('the schedule', () => {
  test('a task starts after what it waits for and after its person is free', () => {
    const { tasks, finishDay } = schedule([
      task('contract', { days: 2, assigneeId: 'ana' }),
      task('api', { days: 3, assigneeId: 'ana', waitsFor: ['contract'] }),
      task('screens', { days: 2, assigneeId: 'ben' }),
      task('connect', { days: 1, assigneeId: 'ben', waitsFor: ['api', 'screens'] }),
    ]);
    const at = Object.fromEntries(tasks.map((t) => [t.key, [t.start, t.end, t.critical]]));
    expect(at.contract).toEqual([0, 2, true]);
    expect(at.api).toEqual([2, 5, true]);
    expect(at.screens).toEqual([0, 2, false]);
    expect(at.connect).toEqual([5, 6, true]);
    expect(finishDay).toBe(6);
  });

  test('one person does one task at a time, so their tasks line up', () => {
    const { tasks } = schedule([
      task('a', { assigneeId: 'ana', days: 2 }),
      task('b', { assigneeId: 'ana', days: 2 }),
    ]);
    expect(tasks.map((t) => [t.start, t.critical])).toEqual([
      [0, true],
      [2, true],
    ]);
  });

  test('an empty plan finishes on day 0', () => {
    expect(schedule([])).toEqual({ tasks: [], finishDay: 0 });
  });
});

describe('days away', () => {
  test('a person’s days away push their tasks on, and the next task waits for them', () => {
    const away = new Map([['ana', new Set([1, 2])]]);
    const { tasks, finishDay } = schedule(
      [
        task('contract', { days: 2, assigneeId: 'ana' }),
        task('api', { days: 1, assigneeId: 'ana', waitsFor: ['contract'] }),
        task('screens', { days: 2, assigneeId: 'ben' }),
      ],
      away,
    );
    const at = Object.fromEntries(tasks.map((t) => [t.key, [t.start, t.end, t.critical]]));
    // Ana works day 0, is away days 1 and 2, then finishes on day 3.
    expect(at.contract).toEqual([0, 4, true]);
    expect(at.api).toEqual([4, 5, true]);
    // Ben is not held up by Ana's days away.
    expect(at.screens).toEqual([0, 2, false]);
    expect(finishDay).toBe(5);
  });

  test('a task waiting on someone away waits for them, across their day away', () => {
    const { tasks } = schedule(
      [
        task('api', { days: 1, assigneeId: 'ana' }),
        task('screens', { days: 1, assigneeId: 'ben', waitsFor: ['api'] }),
      ],
      new Map([['ana', new Set([0])]]),
    );
    const at = Object.fromEntries(tasks.map((t) => [t.key, [t.start, t.end, t.critical]]));
    expect(at.api).toEqual([1, 2, true]);
    expect(at.screens).toEqual([2, 3, true]);
  });

  test('a task starting on a day away starts after it, half days and all', () => {
    const { tasks } = schedule(
      [task('a', { days: 0.5, assigneeId: 'ana' })],
      new Map([['ana', new Set([0])]]),
    );
    expect([tasks[0]!.start, tasks[0]!.end]).toEqual([1, 1.5]);
  });

  test('due days step over days away on weekdays only, from the dates given', () => {
    // Monday 4 January 2027; Ana is away Tuesday, and on Saturday, which changes nothing.
    const tasks = [task('a', { days: 3, assigneeId: 'ana' })];
    const timeOff = new Map([['ana', ['2027-01-05', '2027-01-09', '2026-12-30']]]);
    const due = dueDays(tasks, '2027-01-04', [], timeOff);
    expect(due?.byKey.get('a')).toBe('2027-01-07');
    expect(dueDays(tasks, '2027-01-04')?.byKey.get('a')).toBe('2027-01-06');
    // A day off for everyone and a day away on it count once.
    const both = dueDays(tasks, '2027-01-04', ['2027-01-05'], timeOff);
    expect(both?.byKey.get('a')).toBe('2027-01-07');
  });

  test('the filed plan carries the due days worked round days away', () => {
    const body = toCreateBody(
      {
        planId: '00000000-0000-4000-8000-000000000001',
        title: 'Plan',
        startOn: '2027-01-04',
        timeOff: new Map([['ana', ['2027-01-05']]]),
      },
      [task('a', { days: 2, assigneeId: 'ana' })],
    );
    expect(body.tasks[0]?.dueOn).toBe('2027-01-06');
    expect(body.dueOn).toBe('2027-01-06');
  });
});

describe('editing', () => {
  test('a wait that would close a loop is refused, and a fine one is added once', () => {
    const tasks = [task('a'), task('b', { waitsFor: ['a'] })];
    expect(withWait(tasks, 'a', 'b')).toBeNull();
    expect(withWait(tasks, 'a', 'a')).toBeNull();
    const added = withWait([task('a'), task('b')], 'b', 'a');
    expect(added?.[1]?.waitsFor).toEqual(['a']);
    expect(withWait(added as PlanTask[], 'b', 'a')?.[1]?.waitsFor).toEqual(['a']);
  });

  test('removing a task frees whatever waited for it', () => {
    const left = withoutTask([task('a'), task('b', { waitsFor: ['a'] })], 'a');
    expect(left).toEqual([task('b')]);
  });

  test('a task added by hand gets a fresh key and waits for nothing', () => {
    const tasks = withTask([task('added-1')], {
      title: ' Logo ',
      role: 'design',
      assigneeId: null,
    });
    expect(tasks[1]).toMatchObject({ key: 'added-2', title: 'Logo', days: 1, extra: true });
  });

  test('edits leave the list they came from as it was', () => {
    const before = [task('a')];
    const after = patchTask(before, 'a', { title: 'Renamed' });
    expect(before[0]?.title).toBe('A');
    expect(after[0]?.title).toBe('Renamed');
  });

  test('days are kept to half days within the limit', () => {
    expect(clampDays(1.3)).toBe(1.5);
    expect(clampDays(0)).toBe(0.5);
    expect(clampDays(Number.NaN)).toBe(0.5);
    expect(clampDays(500)).toBe(60);
  });
});

describe('filing', () => {
  test('tasks go in an order they can be done in, with why each waits as its note', () => {
    const body = toCreateBody({ planId: 'p', title: ' Build it ', description: ' ' }, [
      task('ui', { waitsFor: ['api'], because: { api: 'the screens read its data' } }),
      task('api'),
    ]);
    expect(body).toEqual({
      planId: 'p',
      title: 'Build it',
      tasks: [
        { key: 'api', title: 'API', assigneeId: null, days: 1 },
        {
          key: 'ui',
          title: 'UI',
          assigneeId: null,
          days: 1,
          waitsFor: ['api'],
          note: 'Waits for API: the screens read its data',
        },
      ],
    });
  });

  test('with a start day, each task is due on the working day it ends and the issue on the last', () => {
    // Monday 4 January 2027; Ana does the API (3 days), then the screens (2.5).
    const tasks = [
      task('api', { days: 3, assigneeId: 'ana' }),
      task('ui', { days: 2.5, assigneeId: 'ana', waitsFor: ['api'] }),
      task('docs', { days: 0.5 }),
    ];
    const body = toCreateBody({ planId: 'p', title: 'Build it', startOn: '2027-01-04' }, tasks);
    expect(body.dueOn).toBe('2027-01-11');
    expect(Object.fromEntries(body.tasks.map((t) => [t.key, t.dueOn]))).toEqual({
      api: '2027-01-06',
      docs: '2027-01-04',
      ui: '2027-01-11',
    });
    expect(dueDays(tasks, '2027-01-04')?.finish).toBe('2027-01-11');
  });

  test('days off move the due days past them, as weekends do', () => {
    // From Tuesday 22 December 2026, with Christmas and New Year off.
    const tasks = [task('api', { days: 3 }), task('ui', { days: 5, waitsFor: ['api'] })];
    const daysOff = ['2026-12-25', '2027-01-01'];
    const body = toCreateBody(
      { planId: 'p', title: 'Build it', startOn: '2026-12-22', daysOff },
      tasks,
    );
    expect(Object.fromEntries(body.tasks.map((t) => [t.key, t.dueOn]))).toEqual({
      api: '2026-12-24',
      ui: '2027-01-04',
    });
    expect(body.dueOn).toBe('2027-01-04');
    expect(dueDays(tasks, '2026-12-22')?.finish).toBe('2026-12-31');
  });

  test('without a usable start day, nothing is given a due day', () => {
    for (const startOn of [null, '', '1999-01-01']) {
      const body = toCreateBody({ planId: 'p', title: 'Build it', startOn }, [task('a')]);
      expect(body.dueOn).toBeUndefined();
      expect(body.tasks[0]?.dueOn).toBeUndefined();
    }
  });

  test('a plan says why it cannot be added yet', () => {
    expect(notReadyReason(' ', [task('a')])).toBe('Give the issue it goes under a title.');
    expect(notReadyReason('Plan', [])).toBe('Add a task first.');
    expect(notReadyReason('Plan', [task('a', { title: ' ' })])).toBe('Give every task a title.');
    expect(
      notReadyReason('Plan', [task('a', { waitsFor: ['b'] }), task('b', { waitsFor: ['a'] })]),
    ).toBe('Some tasks wait for each other in a loop.');
    expect(notReadyReason('Plan', [task('a')])).toBeNull();
  });

  test('lanes follow the people chosen, then tasks nobody has', () => {
    const lanes = lanesOf(
      [task('a', { assigneeId: 'ben' }), task('b'), task('c', { assigneeId: 'gone' })],
      ['ana', 'ben'],
    );
    expect(lanes.map((lane) => [lane.assigneeId, lane.tasks.map((t) => t.key)])).toEqual([
      ['ana', []],
      ['ben', ['a']],
      [null, ['b', 'c']],
    ]);
  });
});

describe('drafting again after more answers', () => {
  test('keeps changed tasks, added tasks and removals, and drops waits on what left', () => {
    const before = [
      task('api', { title: 'My API', days: 4, edited: true }),
      task('screens', { assigneeId: 'ana' }),
      task('added-1', { title: 'Logo', extra: true, waitsFor: ['gone'] }),
    ];
    const fresh = [
      task('api'),
      task('screens', { assigneeId: 'ben' }),
      task('tests'),
      task('gone'),
    ];
    const after = redrafted(fresh, before, new Set(['gone']));
    expect(after.map((t) => [t.key, t.title, t.days, t.assigneeId, t.waitsFor])).toEqual([
      ['api', 'My API', 4, null, []],
      ['screens', 'SCREENS', 1, 'ben', []],
      ['tests', 'TESTS', 1, null, []],
      ['added-1', 'Logo', 1, null, []],
    ]);
  });

  test('when their arrows and the new draft loop, their changes stay with the draft arrows', () => {
    const before = [
      task('a', { title: 'My A', edited: true, waitsFor: ['b'] }),
      task('b'),
      task('added-1', { title: 'Logo', waitsFor: ['a'] }),
    ];
    const fresh = [task('a'), task('b', { waitsFor: ['a'] })];
    const after = redrafted(fresh, before, new Set());
    expect(after.map((t) => [t.key, t.title, t.waitsFor])).toEqual([
      ['a', 'My A', []],
      ['b', 'B', ['a']],
      ['added-1', 'Logo', ['a']],
    ]);
  });

  test('edits mark a task as changed', () => {
    expect(patchTask([task('a')], 'a', { days: 2 })[0]?.edited).toBe(true);
    expect(withWait([task('a'), task('b')], 'b', 'a')?.[1]?.edited).toBe(true);
  });
});

describe('a draft as the review step starts it', () => {
  const drafted = (key: string, start: number, days: number, waitsFor: string[] = []) => ({
    key,
    title: key,
    role: 'backend' as const,
    days,
    assigneeId: 'ana',
    waitsFor: waitsFor.map((on) => ({ key: on, reason: 'needs-setup', because: 'needs it' })),
    start,
    end: start + days,
    critical: false,
    extra: false,
  });

  test('keeps the planner’s order, so the schedule here matches its own', () => {
    const draft = {
      app: 'calculator',
      platform: 'web' as const,
      platformLabel: 'Web app',
      features: [],
      questions: [],
      tasks: [
        drafted('setup', 0.5, 0.5),
        drafted('contract', 0, 0.5),
        drafted('api', 1, 3, ['setup', 'contract']),
        drafted('huge', 4, 500),
      ],
      criticalPath: [],
      finishDay: 504,
    };
    const tasks = fromDraft(draft);
    expect(tasks.map((t) => t.key)).toEqual(['contract', 'setup', 'api', 'huge']);
    expect(schedule(tasks).tasks.map((t) => [t.key, t.start])).toEqual([
      ['contract', 0],
      ['setup', 0.5],
      ['api', 1],
      ['huge', 4],
    ]);
    expect(tasks[3]?.days).toBe(60);
    expect(tasks[2]?.because).toEqual({ setup: 'needs it', contract: 'needs it' });
  });
});
