import { describe, expect, test } from 'bun:test';
import { noReactions } from '@robis/shared';
import {
  descendants,
  issueChoices,
  leaderLine,
  looksLikeIssueKey,
  nestReplies,
  openAndArchived,
  type Reply,
  repliesLine,
  sortedSpaceHref,
  sortFrom,
  tileTone,
} from '@robis/web/features/spaces/spaces-model.ts';

/** The reply tree and the words around a space, as the pages show them. */

const reply = (id: string, parentId: string | null): Reply => ({
  id,
  parentId,
  authorId: '00000000-0000-4000-8000-000000000001',
  body: id,
  deleted: false,
  editedAt: null,
  depth: 0,
  createdAt: '2026-11-23T09:00:00.000Z',
  reactions: noReactions(),
});

describe('the reply tree', () => {
  test('puts each reply under the one it answers, oldest first at every level', () => {
    const tree = nestReplies([
      reply('a', null),
      reply('b', null),
      reply('a1', 'a'),
      reply('a2', 'a'),
      reply('a1x', 'a1'),
    ]);
    expect(tree.map((n) => n.id)).toEqual(['a', 'b']);
    expect(tree[0]!.children.map((n) => n.id)).toEqual(['a1', 'a2']);
    expect(tree[0]!.children[0]!.children.map((n) => n.id)).toEqual(['a1x']);
    expect(descendants(tree[0]!)).toBe(3);
    expect(descendants(tree[1]!)).toBe(0);
  });

  test('keeps a reply whose parent was not loaded, at the top', () => {
    const tree = nestReplies([reply('orphan', 'gone'), reply('a', null)]);
    expect(tree.map((n) => n.id)).toEqual(['orphan', 'a']);
  });
});

describe('the words around it', () => {
  test('counts replies and leaves zeros out of the helpful line', () => {
    expect(repliesLine(0)).toBe('No replies yet');
    expect(repliesLine(1)).toBe('1 reply');
    expect(repliesLine(4)).toBe('4 replies');
    expect(leaderLine(14, 3)).toBe('14 helpful · 3 answers');
    expect(leaderLine(0, 1)).toBe('1 answer');
    expect(leaderLine(2, 0)).toBe('2 helpful');
  });

  test('gives a space the same tile colour every time', () => {
    expect(tileTone('space-1')).toBe(tileTone('space-1'));
  });
});

describe('open and archived spaces', () => {
  test('open spaces keep their order, and archived ones go apart', () => {
    const spaces = [
      { id: 'a', archivedAt: null },
      { id: 'b', archivedAt: '2026-12-16T10:00:00Z' },
      { id: 'c', archivedAt: null },
    ];
    const { open, archived } = openAndArchived(spaces);
    expect(open.map((space) => space.id)).toEqual(['a', 'c']);
    expect(archived.map((space) => space.id)).toEqual(['b']);
  });
});

describe('a space’s sort in its address', () => {
  test('reads a known sort, and Active for anything else', () => {
    expect(sortFrom('unanswered')).toBe('unanswered');
    expect(sortFrom('top')).toBe('top');
    expect(sortFrom(null)).toBe('active');
    expect(sortFrom('toString')).toBe('active');
    expect(sortFrom('loudest')).toBe('active');
  });

  test('writes the sort, leaving Active unsaid', () => {
    expect(sortedSpaceHref('ws-1', 'sp-1', 'unanswered')).toBe(
      '/workspaces/ws-1/spaces/sp-1?sort=unanswered',
    );
    expect(sortedSpaceHref('ws-1', 'sp-1', 'active')).toBe('/workspaces/ws-1/spaces/sp-1');
  });
});

describe('picking an issue to link', () => {
  const issue = (id: string, key: string | null = null) => ({ id, title: `Issue ${id}`, key });

  test('a typed key reads as one, in any case, and words do not', () => {
    expect(looksLikeIssueKey(' web-12 ')).toBe(true);
    expect(looksLikeIssueKey('WEB-12')).toBe(true);
    expect(looksLikeIssueKey('vpn drops')).toBe(false);
    expect(looksLikeIssueKey('web-')).toBe(false);
  });

  test('the issue a key names comes first, then the search, each once, none already linked', () => {
    const choices = issueChoices(
      issue('a', 'WEB-1'),
      [issue('b'), issue('a'), issue('c'), issue('d')],
      new Set(['c']),
    );
    expect(choices.map((c) => c.id)).toEqual(['a', 'b', 'd']);
  });

  test('a few at most are offered', () => {
    const many = Array.from({ length: 12 }, (_, at) => issue(String(at)));
    expect(issueChoices(null, many, new Set())).toHaveLength(6);
  });
});
