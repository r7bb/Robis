import { describe, expect, test } from 'bun:test';
import { ISSUE_LABELS_MAX, type IssueStatus } from '@robis/shared';
import { allowedCommands, rankCommands } from '@robis/web/lib/commands.ts';
import {
  boardCommands,
  issueCommands,
  issueLabelCommands,
  savedViewCommands,
} from '@robis/web/lib/page-commands.ts';

/** What the board and the issue page add to the palette (C2). */

const label = (status: IssueStatus) => status.toLowerCase();

describe("the open issue's status", () => {
  test('offers every other status, and sets the one chosen', () => {
    const set: IssueStatus[] = [];
    const [parent] = issueCommands({
      issueKey: 'REL-2',
      status: 'TODO',
      statusLabel: label,
      setStatus: (s) => set.push(s),
    });
    expect(parent?.children?.map((c) => c.title)).toEqual([
      'Change status to in_progress',
      'Change status to in_review',
      'Change status to done',
    ]);
    parent?.children?.[2]?.run?.();
    expect(set).toEqual(['DONE']);
  });

  test('typing the status finds it straight away', () => {
    const commands = issueCommands({
      issueKey: 'REL-2',
      status: 'TODO',
      statusLabel: label,
      setStatus: () => undefined,
    });
    expect(rankCommands(commands, 'done').map((c) => c.id)).toEqual(['issue-status:DONE']);
  });

  test('a guest is offered none of it, as the status field is closed to them', () => {
    const commands = issueCommands({
      issueKey: 'REL-2',
      status: 'TODO',
      statusLabel: label,
      setStatus: () => undefined,
    });
    expect(allowedCommands(commands, 'GUEST')).toEqual([]);
    expect(allowedCommands(commands, 'MEMBER')).toHaveLength(1);
  });

  test('copying the issue’s link is offered to anyone who can read it, a guest too', () => {
    const copied: string[] = [];
    const commands = issueCommands({
      issueKey: 'REL-2',
      status: 'TODO',
      statusLabel: label,
      setStatus: () => undefined,
      copyLink: () => copied.push('REL-2'),
    });
    const [copy] = rankCommands(commands, 'copy link');
    expect(copy?.title).toBe('Copy link to REL-2');
    expect(allowedCommands(commands, 'GUEST').map((c) => c.id)).toEqual(['issue-copy-link']);
    copy?.run?.();
    expect(copied).toEqual(['REL-2']);
  });

  test('where Sapha can answer, the palette asks it about the issue, a guest too', () => {
    const asked: string[] = [];
    const commands = issueCommands({
      issueKey: 'REL-2',
      status: 'TODO',
      statusLabel: label,
      setStatus: () => undefined,
      askSapha: () => asked.push('REL-2'),
    });
    const [ask] = rankCommands(commands, 'ask sapha');
    expect(ask?.title).toBe('Ask Sapha about REL-2');
    ask?.run?.();
    expect(asked).toEqual(['REL-2']);
    // Asking changes nothing, so a guest, who may read the issue, is offered it.
    expect(allowedCommands(commands, 'GUEST').map((c) => c.id)).toEqual(['issue-ask-sapha']);
  });
});

describe('the board', () => {
  const base = {
    projectName: 'Release',
    compose: () => undefined,
    selecting: false,
    toggleSelecting: () => undefined,
    filtered: false,
    clearFilters: () => undefined,
    showShortcuts: () => undefined,
  };

  test('new issue here and select issues, for those who may; the shortcuts for all', () => {
    expect(allowedCommands(boardCommands(base), 'MEMBER').map((c) => c.title)).toEqual([
      'New issue in Release',
      'Select issues',
      'Keyboard shortcuts',
    ]);
    expect(allowedCommands(boardCommands(base), 'GUEST').map((c) => c.title)).toEqual([
      'Keyboard shortcuts',
    ]);
  });

  test('plan a project on the board, for members only', () => {
    const opened: string[] = [];
    const commands = boardCommands({ ...base, planProject: () => opened.push('plan') });
    const plan = allowedCommands(commands, 'MEMBER').find((c) => c.id === 'plan-project');
    expect(plan?.title).toBe('Plan a project on Release');
    plan?.run?.();
    expect(opened).toEqual(['plan']);
    expect(allowedCommands(commands, 'GUEST').map((c) => c.id)).not.toContain('plan-project');
  });

  test('triage, where the board has it on, for members only', () => {
    const opened: string[] = [];
    const commands = boardCommands({ ...base, openTriage: () => opened.push('triage') });
    const triage = allowedCommands(commands, 'MEMBER').find((c) => c.id === 'open-triage');
    expect(triage?.title).toBe('Triage for Release');
    triage?.run?.();
    expect(opened).toEqual(['triage']);
    expect(allowedCommands(commands, 'GUEST').map((c) => c.id)).not.toContain('open-triage');
    expect(boardCommands(base).map((c) => c.id)).not.toContain('open-triage');
  });

  test('watch the board, or stop, for anyone, once it is known which', () => {
    const toggled: string[] = [];
    const toggle = () => toggled.push('toggle');
    expect(boardCommands(base).map((c) => c.id)).not.toContain('watch-board');
    const off = boardCommands({ ...base, watch: { watching: false, toggle } });
    const watch = allowedCommands(off, 'GUEST').find((c) => c.id === 'watch-board');
    expect(watch?.title).toBe('Watch Release');
    watch?.run?.();
    expect(toggled).toEqual(['toggle']);
    const on = boardCommands({ ...base, watch: { watching: true, toggle } });
    expect(on.find((c) => c.id === 'watch-board')?.title).toBe('Stop watching Release');
  });

  test('show my issues once it is known who I am, and the issues nobody has taken', () => {
    const narrowed: string[] = [];
    const narrowToAssignee = (assignee: string) => narrowed.push(assignee);
    const before = boardCommands({ ...base, narrowToAssignee }).map((c) => c.id);
    expect(before).toContain('show-unassigned');
    expect(before).not.toContain('show-mine');
    const commands = boardCommands({ ...base, me: 'u-me', narrowToAssignee });
    commands.find((c) => c.id === 'show-mine')?.run?.();
    commands.find((c) => c.id === 'show-unassigned')?.run?.();
    expect(narrowed).toEqual(['u-me', 'none']);
    expect(boardCommands(base).map((c) => c.id)).not.toContain('show-unassigned');
  });

  test('quick views for blocked, stuck and overdue work, for anyone', () => {
    const views: unknown[] = [];
    const commands = boardCommands({ ...base, narrowTo: (view) => views.push(view) });
    const quick = allowedCommands(commands, 'GUEST').filter((c) => c.id.startsWith('show-'));
    expect(quick.map((c) => c.title)).toEqual([
      'Show blocked issues',
      'Show stuck work',
      'Show overdue issues',
    ]);
    for (const command of quick) command.run?.();
    expect(views).toEqual([{ blocked: 'yes' }, { stuck: 'yes' }, { due: 'overdue' }]);
    expect(boardCommands(base).map((c) => c.id)).not.toContain('show-blocked');
  });

  test('clearing filters only when there are some, for anyone', () => {
    const commands = boardCommands({ ...base, filtered: true, selecting: true });
    expect(allowedCommands(commands, 'GUEST').map((c) => c.title)).toEqual([
      'Keyboard shortcuts',
      'Clear filters',
    ]);
    expect(commands.map((c) => c.title)).toContain('Stop selecting issues');
  });
});

describe("the open issue's labels", () => {
  const LABELS = [
    { id: 'a', name: 'Bug' },
    { id: 'b', name: 'Design' },
  ];

  test('offers to add the labels it lacks and remove those it has, and sets the result', () => {
    const set: string[][] = [];
    const [parent] = issueLabelCommands({
      issueKey: 'REL-2',
      labels: LABELS,
      current: ['b'],
      setLabels: (ids) => set.push(ids),
    });
    expect(parent?.title).toBe('Labels of REL-2…');
    expect(parent?.children?.map((c) => c.title)).toEqual(['Add label Bug', 'Remove label Design']);
    parent?.children?.[0]?.run?.();
    parent?.children?.[1]?.run?.();
    expect(set).toEqual([['b', 'a'], []]);
  });

  test('found by the label’s name, and never offered to a guest', () => {
    const commands = issueLabelCommands({
      issueKey: 'REL-2',
      labels: LABELS,
      current: [],
      setLabels: () => undefined,
    });
    expect(rankCommands(commands, 'design').map((c) => c.id)).toEqual(['issue-label:b']);
    expect(allowedCommands(commands, 'GUEST')).toEqual([]);
  });

  test('no labels in the workspace, nothing; at the most an issue carries, only removing', () => {
    expect(
      issueLabelCommands({ issueKey: 'REL-2', labels: [], current: [], setLabels: () => {} }),
    ).toEqual([]);
    const many = Array.from({ length: ISSUE_LABELS_MAX + 1 }, (_, i) => ({
      id: `l${i}`,
      name: `L${i}`,
    }));
    const [parent] = issueLabelCommands({
      issueKey: 'REL-2',
      labels: many,
      current: many.slice(0, ISSUE_LABELS_MAX).map((l) => l.id),
      setLabels: () => undefined,
    });
    expect(parent?.children?.every((c) => c.title.startsWith('Remove'))).toBe(true);
    expect(parent?.children).toHaveLength(ISSUE_LABELS_MAX);
  });
});

describe('saved views in the palette', () => {
  const views = [
    { id: 'a', name: 'Done this cycle' },
    { id: 'b', name: 'Overdue by person' },
  ];

  test('nothing to offer on a board with no saved views', () => {
    expect(savedViewCommands([], () => {})).toEqual([]);
  });

  test('one entry lists them, and a search finds a view by name on its own', () => {
    const opened: string[] = [];
    const commands = savedViewCommands(views, (id) => opened.push(id));
    expect(commands.map((c) => c.title)).toEqual(['Open a saved view…']);
    expect(commands[0]?.children?.map((c) => c.title)).toEqual([
      'Open view Done this cycle',
      'Open view Overdue by person',
    ]);
    const found = rankCommands(commands, 'overdue');
    expect(found.map((c) => c.id)).toEqual(['saved-view:b']);
    found[0]?.run?.();
    expect(opened).toEqual(['b']);
  });

  test('anyone who can read the board may open one, a guest too', () => {
    const commands = savedViewCommands(views, () => {});
    expect(allowedCommands(commands, 'GUEST')).toHaveLength(1);
  });
});
