import { describe, expect, test } from 'bun:test';
import { dueSaying, notificationHref, relativeDay } from '@robis/web/lib/notification-text.ts';
import { linkOf } from '@robis/worker/notification-mail';

describe('where an inbox entry leads', () => {
  test('a mention in a post, or in a comment on one, opens the feed at the post', () => {
    expect(
      notificationHref({
        kind: 'mention',
        workspaceId: 'w1',
        actorName: 'Ada',
        payload: { postId: '6a1e2f3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b', excerpt: 'Over to you' },
      }),
    ).toBe('/workspaces/w1/feed#post-6a1e2f3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b');
  });

  test('a comment on an issue opens the issue at the comment; an older one without it, at the issue', () => {
    const at = (payload: Record<string, string>) =>
      notificationHref({ kind: 'issue_comment', workspaceId: 'w1', actorName: 'Ada', payload });
    expect(at({ issueId: 'i1', commentId: 'c1' })).toBe('/workspaces/w1/issues/i1#comment-c1');
    expect(at({ issueId: 'i1' })).toBe('/workspaces/w1/issues/i1');
  });

  test('anything it cannot place opens the workspace, as before', () => {
    expect(
      notificationHref({ kind: 'mention', workspaceId: 'w1', actorName: 'Ada', payload: {} }),
    ).toBe('/workspaces/w1');
  });
});

describe('where a notification email leads', () => {
  test('a comment on an issue: the issue, at the comment', () => {
    const row = { workspaceId: 'w1', kind: 'issue_comment' };
    expect(linkOf('https://robis.example', row, { issueId: 'i1', commentId: 'c1' })).toBe(
      'https://robis.example/workspaces/w1/issues/i1#comment-c1',
    );
    expect(linkOf('https://robis.example', row, { issueId: 'i1' })).toBe(
      'https://robis.example/workspaces/w1/issues/i1',
    );
  });
});

describe('an issue due, said as it is read', () => {
  test('tomorrow, today, or past, from the day it is due', () => {
    expect(dueSaying('2026-12-13', '2026-12-12')).toBe('Due tomorrow:');
    expect(dueSaying('2026-12-12', '2026-12-12')).toBe('Due today:');
    expect(dueSaying('2026-12-10', '2026-12-12')).toBe('Was due:');
    expect(dueSaying('2026-12-20', '2026-12-12')).toBe('Due soon:');
  });

  test('an older entry without its day says tomorrow, as it always did', () => {
    expect(dueSaying(undefined, '2026-12-12')).toBe('Due tomorrow:');
  });
});

describe('the day a note is about, as it is read', () => {
  test('later, tomorrow, today or past', () => {
    expect(relativeDay('2026-12-20', '2026-12-12')).toBe('later');
    expect(relativeDay('2026-12-13', '2026-12-12')).toBe('tomorrow');
    expect(relativeDay('2026-12-12', '2026-12-12')).toBe('today');
    expect(relativeDay('2026-12-01', '2026-12-12')).toBe('past');
  });

  test('a note without a day, or with something that is not one, is tomorrow, as it always said', () => {
    expect(relativeDay(undefined, '2026-12-12')).toBe('tomorrow');
    expect(relativeDay(42, '2026-12-12')).toBe('tomorrow');
    expect(relativeDay('soon', '2026-12-12')).toBe('tomorrow');
  });
});
