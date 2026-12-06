import { describe, expect, test } from 'bun:test';
import { RECENT_KEPT, withVisit } from '@robis/web/lib/recent-issues.ts';
import { type WorkspaceSources, workspaceCommands } from '@robis/web/lib/workspace-commands.ts';

const issue = (n: number) => ({ id: `i${n}`, key: `REL-${n}`, title: `Issue ${n}` });

describe('issues opened lately', () => {
  test('the newest first, an issue opened again moved to the front, not listed twice', () => {
    const list = withVisit(withVisit(withVisit([], issue(1)), issue(2)), issue(1));
    expect(list.map((i) => i.id)).toEqual(['i1', 'i2']);
  });

  test('a renamed issue keeps its new title', () => {
    const list = withVisit([issue(1)], { ...issue(1), title: 'Renamed' });
    expect(list).toEqual([{ id: 'i1', key: 'REL-1', title: 'Renamed' }]);
  });

  test('only the last few are kept, and the list given is left as it was', () => {
    const before = Array.from({ length: RECENT_KEPT }, (_, n) => issue(n));
    const after = withVisit(before, issue(99));
    expect(after).toHaveLength(RECENT_KEPT);
    expect(after[0]?.id).toBe('i99');
    expect(before).toHaveLength(RECENT_KEPT);
    expect(before[0]?.id).toBe('i0');
  });
});

describe('the palette’s Recent group', () => {
  const visited: string[] = [];
  const s: WorkspaceSources = {
    workspaceId: 'ws-1',
    projects: [],
    channels: [],
    people: [],
    hits: [],
    query: '',
    currentProjectId: null,
    pageFilesIssues: false,
    go: (href) => visited.push(href),
    recent: [issue(4), issue(7)],
  };

  test('each issue opened lately, by key and title, opening its page', () => {
    const recent = workspaceCommands(s).local.filter((c) => c.group === 'Recent');
    expect(recent.map((c) => c.title)).toEqual(['REL-4 Issue 4', 'REL-7 Issue 7']);
    recent[1]?.run?.();
    expect(visited).toEqual(['/workspaces/ws-1/issues/i7']);
  });
});
