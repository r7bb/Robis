import { describe, expect, test } from 'bun:test';
import { rankCommands } from '@robis/web/lib/commands.ts';
import { type WorkspaceSources, workspaceCommands } from '@robis/web/lib/workspace-commands.ts';
import { anywhereShortcuts, isHelpKey } from '@robis/web/lib/workspace-keys.ts';

describe('the shortcuts that work on any page', () => {
  test('a member is told of the palette, a new issue, focus mode, the chat and this list', () => {
    expect(anywhereShortcuts('MEMBER').map((s) => s.does)).toEqual([
      'The palette',
      'New issue',
      'Focus mode: hide the side panels',
      'Open or close the chat',
      'These shortcuts',
    ]);
  });

  test('nobody is promised a key that does nothing for them', () => {
    expect(anywhereShortcuts(undefined).map((s) => s.does)).not.toContain('New issue');
  });
});

describe('the key that opens them', () => {
  const key = (over: Partial<Parameters<typeof isHelpKey>[0]>) => ({
    key: '?',
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    repeat: false,
    ...over,
  });
  test('? alone, not with Command, Control or Alt, not held', () => {
    expect(isHelpKey(key({}))).toBe(true);
    expect(isHelpKey(key({ metaKey: true }))).toBe(false);
    expect(isHelpKey(key({ ctrlKey: true }))).toBe(false);
    expect(isHelpKey(key({ altKey: true }))).toBe(false);
    expect(isHelpKey(key({ repeat: true }))).toBe(false);
    expect(isHelpKey(key({ key: '/' }))).toBe(false);
  });
});

describe('the palette’s way to them', () => {
  test('Keyboard shortcuts, opening the list', () => {
    let opened = 0;
    const s: WorkspaceSources = {
      workspaceId: 'ws-1',
      projects: [],
      channels: [],
      people: [],
      hits: [],
      query: '',
      currentProjectId: null,
      pageFilesIssues: false,
      go: () => undefined,
      help: () => {
        opened++;
      },
    };
    const command = workspaceCommands(s).local.find((c) => c.id === 'shortcuts');
    expect(command?.title).toBe('Keyboard shortcuts');
    command?.run?.();
    expect(opened).toBe(1);
  });
});

describe('a board named like the shortcuts', () => {
  test('typing the board’s name finds the board, not Keyboard shortcuts or a recent issue', () => {
    const s: WorkspaceSources = {
      workspaceId: 'ws-1',
      projects: [{ id: 'p-keys', key: 'KEY', name: 'Keys', archived: false }],
      channels: [],
      people: [],
      hits: [],
      query: 'Keys board',
      currentProjectId: null,
      pageFilesIssues: false,
      go: () => undefined,
      help: () => undefined,
      recent: [{ id: 'i1', key: 'KEY-1', title: 'First by keyboard' }],
    };
    const ranked = rankCommands(workspaceCommands(s).local, 'Keys board');
    expect(ranked.map((c) => c.id)).toEqual(['board:p-keys']);
  });
});
