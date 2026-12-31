import { describe, expect, test } from 'bun:test';
import { hears, recipientOf, type ServerEvent } from '@robis/shared';
import {
  COALESCE_MS,
  coalescer,
  concernsBoard,
  concernsIssue,
  staleKeys,
} from '@robis/web/lib/realtime-events.ts';

/**
 * What the web app does with a realtime event (stage 3, item 23): which
 * cached queries it makes stale, and whether an open board or issue page
 * needs to pull at all. A chat message is not a reason to sync a board.
 */

const W = 'w1';
const ids = { workspaceId: W, actorId: 'a1' };
const issueCreated: ServerEvent = { type: 'issue.created', projectId: 'p1', issueId: 'i1', ...ids };
const issueUpdated: ServerEvent = { type: 'issue.updated', projectId: 'p1', issueId: 'i1', ...ids };
const chat: ServerEvent = { type: 'message.created', channelId: 'c1', messageId: 'm1', ...ids };

/** A timer you advance by hand. */
function manualTimers() {
  let due: (() => void) | null = null;
  let scheduled = 0;
  return {
    timers: {
      set: (run: () => void, _ms: number) => {
        due = run;
        scheduled += 1;
        return scheduled;
      },
      clear: () => {
        due = null;
      },
    },
    fire: () => {
      const run = due;
      due = null;
      run?.();
    },
    scheduled: () => scheduled,
  };
}

describe('which events a page acts on', () => {
  test('a chat message causes no board sync, and no issue refresh', () => {
    expect(concernsBoard(chat, 'p1')).toBe(false);
    expect(concernsIssue(chat, 'i1')).toBe(false);
  });

  test("a board pulls for its own project's issues only", () => {
    expect(concernsBoard(issueCreated, 'p1')).toBe(true);
    expect(concernsBoard(issueUpdated, 'p1')).toBe(true);
    expect(concernsBoard({ ...issueUpdated, projectId: 'p2' }, 'p1')).toBe(false);
    expect(concernsBoard({ type: 'comment.created', issueId: 'i1', ...ids }, 'p1')).toBe(false);
  });

  test('an issue page refreshes for that issue, its comments and its images only', () => {
    expect(concernsIssue(issueUpdated, 'i1')).toBe(true);
    expect(concernsIssue({ type: 'comment.created', issueId: 'i1', ...ids }, 'i1')).toBe(true);
    expect(concernsIssue({ type: 'comment.created', issueId: 'i2', ...ids }, 'i1')).toBe(false);
    expect(concernsIssue({ ...issueUpdated, issueId: 'i2' }, 'i1')).toBe(false);
  });
});

describe('what an event makes stale', () => {
  test('a meeting changed refreshes the meetings, the week, the inbox, where a heads-up for it may now be overtaken, and the committees, which show their next meeting', () => {
    expect(staleKeys({ type: 'meeting.changed', meetingId: 'm1', ...ids })).toEqual([
      ['meetings', W],
      ['calendar-week', W],
      ['notifications'],
      ['committees', W],
    ]);
  });

  test('a new issue refreshes its project’s issues, the project list, its triage inbox, what is blocked and the graphs, the Feed, Insights, its board’s cycles, Signals, the Trash, board dependencies, the hill, its hand-off and the risks it may reduce', () => {
    expect(staleKeys(issueCreated)).toEqual([
      ['issues', W, 'p1'],
      ['projects', W],
      ['triage', W, 'p1'],
      ['triage-similar', W],
      ['insights-triage', W],
      ['project-blocked', W],
      ['issue-blocks', W],
      ['project-graph', W],
      ['feed-projects', W],
      ['feed-celebrations', W],
      ['insights-flow', W],
      ['calendar-week', W],
      ['cycles', W, 'p1'],
      ['milestones', W, 'p1'],
      ['customers', W],
      ['signals', W],
      ['cycle-burnup', W],
      ['cycles-current', W],
      ['workload', W],
      ['releases', W],
      ['release', W],
      ['forecast', W],
      ['trash', W],
      ['board-dependencies', W],
      ['hill', W, 'p1'],
      ['handoffs', W],
      ['risks', W],
    ]);
  });

  test('a chat message refreshes only that channel, the unread counts and your waiting reminders', () => {
    expect(staleKeys(chat)).toEqual([
      ['messages', W, 'c1'],
      ['channel-reads', W],
      ['answer-reminders', W],
    ]);
  });

  test('a message changed refreshes its channel, and Needs you for an ask made or closed', () => {
    const updated = { ...chat, type: 'message.updated' } as const;
    expect(staleKeys(updated)).toEqual([['messages', W, 'c1'], ['asks']]);
  });

  test('a reaction refreshes only that channel', () => {
    const reacted = { ...chat, type: 'message.reacted' } as const;
    expect(staleKeys(reacted)).toEqual([['messages', W, 'c1']]);
  });

  test('a member change refreshes the roster and every open profile there (B2)', () => {
    const changed = { type: 'member.changed', workspaceId: W, actorId: 'u1' } as const;
    expect(staleKeys(changed)).toContainEqual(['profile', W]);
    // Someone joined or turned celebrations off (Phase 2c).
    expect(staleKeys(changed)).toContainEqual(['feed-celebrations', W]);
  });

  test('a label made, changed or deleted refreshes the workspace’s labels', () => {
    const changed = { type: 'label.changed', workspaceId: W, actorId: 'u1' } as const;
    expect(staleKeys(changed)).toEqual([['labels', W]]);
    // A merge or a delete changes the labels cards and issues carry.
    expect(concernsBoard(changed, 'p1')).toBe(true);
    expect(concernsIssue(changed, 'i1')).toBe(true);
  });

  test('a story refreshes the bar; the owner’s switch refreshes the workspace too (B2)', () => {
    const story = { type: 'story.changed', workspaceId: W, storyId: 's1', actorId: 'u1' } as const;
    expect(staleKeys(story)).toEqual([['stories', W]]);
    expect(staleKeys({ ...story, storyId: null })).toEqual([
      ['stories', W],
      ['workspace', W],
    ]);
  });

  test('a sign-up sheet changed refreshes the sign-ups page, the week and your shifts on Your day', () => {
    const changed = { type: 'signup_sheets.changed', workspaceId: W, actorId: null } as const;
    expect(staleKeys(changed)).toEqual([
      ['signup-sheets', W],
      ['calendar-week', W],
      ['my-signup-shifts'],
    ]);
  });
});

describe('coalescing', () => {
  test('everything within the window flushes once, together', () => {
    const clock = manualTimers();
    const flushed: number[][] = [];
    const batch = coalescer<number>((items) => flushed.push(items), COALESCE_MS, clock.timers);

    batch.push(1);
    batch.push(2);
    batch.push(3);
    expect(flushed).toEqual([]);
    expect(clock.scheduled()).toBe(1);

    clock.fire();
    expect(flushed).toEqual([[1, 2, 3]]);

    batch.push(4);
    clock.fire();
    expect(flushed).toEqual([[1, 2, 3], [4]]);
  });

  test('the window is 150 ms', () => {
    expect(COALESCE_MS).toBe(150);
  });

  test('a cancelled batch never flushes', () => {
    const clock = manualTimers();
    const flushed: number[][] = [];
    const batch = coalescer<number>((items) => flushed.push(items), COALESCE_MS, clock.timers);
    batch.push(1);
    batch.cancel();
    clock.fire();
    expect(flushed).toEqual([]);
  });
});

describe('your own notifications', () => {
  const event: ServerEvent = { type: 'notification.created', workspaceId: 'w', userId: 'u' };

  test('a notification is for its one recipient; anything else is the workspace’s', () => {
    expect(recipientOf(event)).toBe('u');
    expect(
      recipientOf({ type: 'member.changed', workspaceId: 'w', actorId: 'a' } as ServerEvent),
    ).toBeNull();
  });

  test('it makes the inbox read itself again, and Needs you for an ask', () => {
    expect(staleKeys(event)).toEqual([['notifications'], ['asks']]);
  });

  test('scopes alone would let any page hear it, which is why the gateway sends it by recipient', () => {
    expect(hears(null, event)).toBe(true);
  });
});
