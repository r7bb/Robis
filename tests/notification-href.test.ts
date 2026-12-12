import { describe, expect, test } from 'bun:test';
import { notificationHref } from '@robis/web/lib/notification-text.ts';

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

  test('anything it cannot place opens the workspace, as before', () => {
    expect(
      notificationHref({ kind: 'mention', workspaceId: 'w1', actorName: 'Ada', payload: {} }),
    ).toBe('/workspaces/w1');
  });
});
