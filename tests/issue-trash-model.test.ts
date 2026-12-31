import { describe, expect, test } from 'bun:test';
import {
  contracts,
  forgetPersonInSnapshot,
  type IssueSnapshot,
  planRestore,
  type RestoreFacts,
  snapshotFileBytes,
  snapshotFileKeys,
  snapshotReferences,
  TRASH_KEEP_DAYS,
  trashDaysLeft,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The Trash, decided without a database: what a deleted issue brings back
 * with it when what it pointed at has gone since, what a deleted account
 * takes out of it, and which files it keeps.
 */

const ISSUE = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER = 'aaaaaaaa-0000-4000-8000-000000000002';
const GONE_ISSUE = 'aaaaaaaa-0000-4000-8000-000000000003';
const CHILD = 'aaaaaaaa-0000-4000-8000-000000000004';
const ADA = 'bbbbbbbb-0000-4000-8000-000000000001';
const BOB = 'bbbbbbbb-0000-4000-8000-000000000002';
const RESTORER = 'bbbbbbbb-0000-4000-8000-000000000003';
const BUG = 'cccccccc-0000-4000-8000-000000000001';
const OLD_LABEL = 'cccccccc-0000-4000-8000-000000000002';
const CYCLE = 'dddddddd-0000-4000-8000-000000000001';
const C1 = 'eeeeeeee-0000-4000-8000-000000000001';
const C2 = 'eeeeeeee-0000-4000-8000-000000000002';
const BOARD = 'ffffffff-0000-4000-8000-000000000001';

function snapshot(): IssueSnapshot {
  return {
    version: 1,
    issue: {
      id: ISSUE,
      project_id: BOARD,
      number: 12,
      title: 'Checkout fails',
      assignee_id: BOB,
      delegate_id: null,
      created_by: ADA,
      cycle_id: CYCLE,
      milestone_id: null,
      release_id: null,
      parent_id: OTHER,
      duplicate_of_id: GONE_ISSUE,
      request_form_id: null,
    },
    comments: [
      { id: C1, issue_id: ISSUE, author_id: ADA, pinned_by: BOB, body: 'Seen on Safari' },
      { id: C2, issue_id: ISSUE, author_id: BOB, pinned_by: null, body: 'Me too' },
    ],
    commentMentions: [{ comment_id: C1, user_id: BOB, handle: 'bob' }],
    commentReactions: [
      { comment_id: C1, user_id: ADA, reaction: 'like' },
      { comment_id: C2, user_id: BOB, reaction: 'like' },
    ],
    attachments: [
      { id: 'f1', issue_id: ISSUE, comment_id: null, uploader_id: BOB, storage_key: 'k/1' },
      { id: 'f2', issue_id: ISSUE, comment_id: C2, uploader_id: ADA, storage_key: 'k/2' },
    ],
    labels: [
      { issue_id: ISSUE, label_id: BUG },
      { issue_id: ISSUE, label_id: OLD_LABEL },
    ],
    watchers: [
      { user_id: ADA, issue_id: ISSUE },
      { user_id: BOB, issue_id: ISSUE },
    ],
    stars: [{ user_id: BOB, issue_id: ISSUE }],
    blocks: [
      { blocker_id: OTHER, blocked_id: ISSUE, created_by: ADA },
      { blocker_id: ISSUE, blocked_id: GONE_ISSUE, created_by: ADA },
    ],
    relations: [{ low_id: ISSUE, high_id: OTHER, created_by: BOB }],
    customerRequests: [],
    timeEntries: [
      { id: 't1', user_id: BOB, minutes: 30, note: 'Looked into it' },
      { id: 't2', user_id: ADA, minutes: 15, note: 'Paired' },
    ],
    threadLinks: [],
    pullRequests: [{ issue_id: ISSUE, repo: 'acme/web', number: 7 }],
    imports: [
      { project_id: BOARD, source_key: 'csv:1', issue_id: ISSUE },
      { project_id: OTHER, source_key: 'csv:9', issue_id: ISSUE },
    ],
    subIssueIds: [CHILD],
    duplicateIds: [],
  };
}

/** Everything still standing, but what a test takes away. */
function facts(overrides: Partial<RestoreFacts> = {}): RestoreFacts {
  return {
    restorerId: RESTORER,
    users: new Set([ADA, BOB]),
    liveUsers: new Set([ADA, BOB]),
    members: new Set([ADA, BOB]),
    labels: new Set([BUG, OLD_LABEL]),
    issues: new Set([OTHER, GONE_ISSUE, CHILD]),
    parentAllowed: true,
    freeSubIssues: new Set([CHILD]),
    freeDuplicates: new Set(),
    openCycles: new Set([CYCLE]),
    milestones: new Set(),
    releases: new Set(),
    customers: new Set(),
    threads: new Set(),
    requestForms: new Set(),
    risks: new Set(),
    states: new Set(),
    fields: new Map(),
    ...overrides,
  };
}

describe('bringing an issue back', () => {
  test('with everything still there, it all comes back as it was', () => {
    const plan = planRestore(snapshot(), facts());
    expect(plan.issue).toEqual(snapshot().issue);
    expect(plan.lists.comments).toHaveLength(2);
    expect(plan.lists.labels).toHaveLength(2);
    expect(plan.lists.watchers).toHaveLength(2);
    expect(plan.lists.blocks).toHaveLength(2);
    expect(plan.lists.attachments).toHaveLength(2);
    expect(plan.reattachSubIssues).toEqual([CHILD]);
  });

  test('a label deleted since stays off; the rest come back', () => {
    const plan = planRestore(snapshot(), facts({ labels: new Set([BUG]) }));
    expect(plan.lists.labels.map((l) => l.label_id)).toEqual([BUG]);
  });

  test('someone who left the workspace is no longer its assignee, watcher or starrer', () => {
    const plan = planRestore(snapshot(), facts({ members: new Set([ADA]) }));
    expect(plan.issue.assignee_id).toBeNull();
    expect(plan.lists.watchers.map((w) => w.user_id)).toEqual([ADA]);
    expect(plan.lists.stars).toEqual([]);
    // Their words stay, as they do on any issue.
    expect(plan.lists.comments.map((c) => c.author_id)).toEqual([ADA, BOB]);
  });

  test('a cycle that has finished, and other issues that have gone, are let go', () => {
    const plan = planRestore(
      snapshot(),
      facts({ openCycles: new Set(), issues: new Set([OTHER]), parentAllowed: false }),
    );
    expect(plan.issue.cycle_id).toBeNull();
    expect(plan.issue.duplicate_of_id).toBeNull();
    expect(plan.issue.parent_id).toBeNull();
    // The link to the issue now gone is dropped; the one to an issue still here comes back.
    expect(plan.lists.blocks).toEqual([{ blocker_id: OTHER, blocked_id: ISSUE, created_by: ADA }]);
    expect(plan.lists.relations).toHaveLength(1);
  });

  test('a sub-issue that found another parent meanwhile is left where it is', () => {
    const plan = planRestore(snapshot(), facts({ freeSubIssues: new Set() }));
    expect(plan.reattachSubIssues).toEqual([]);
  });

  test('a filer whose account has gone hands the issue to whoever brings it back', () => {
    const plan = planRestore(snapshot(), facts({ users: new Set([BOB]) }));
    expect(plan.issue.created_by).toBe(RESTORER);
    // A comment cannot outlive its author's account: theirs, and what hung off it, stay out.
    expect(plan.lists.comments.map((c) => c.id)).toEqual([C2]);
    expect(plan.lists.commentReactions.map((r) => r.comment_id)).toEqual([C2]);
    expect(plan.lists.commentMentions).toEqual([]);
    expect(plan.lists.timeEntries.map((t) => t.user_id)).toEqual([BOB]);
    expect(plan.lists.attachments.find((a) => a.id === 'f2')?.uploader_id).toBeNull();
    expect(plan.lists.relations[0]?.created_by).toBe(BOB);
    expect(plan.lists.blocks[0]?.created_by).toBeNull();
  });

  test('an account deleted while it waited leaves its words, but not its reactions or notes', () => {
    const plan = planRestore(snapshot(), facts({ liveUsers: new Set([BOB]) }));
    expect(plan.lists.comments).toHaveLength(2);
    expect(plan.lists.commentReactions.map((r) => r.user_id)).not.toContain(ADA);
    expect(plan.lists.timeEntries.find((t) => t.id === 't2')).toMatchObject({
      minutes: 15,
      note: null,
    });
    expect(plan.lists.timeEntries.find((t) => t.id === 't1')?.note).toBe('Looked into it');
    expect(plan.lists.threadLinks.map((l) => l.linked_by)).not.toContain(ADA);
  });

  test('a pin by someone gone is cleared, the comment kept', () => {
    const plan = planRestore(snapshot(), facts({ users: new Set([ADA]) }));
    expect(plan.lists.comments.find((c) => c.id === C1)?.pinned_by).toBeNull();
  });

  test('only the import marks of its own board come back', () => {
    const plan = planRestore(snapshot(), facts());
    expect(plan.lists.imports.map((i) => i.source_key)).toEqual(['csv:1']);
  });

  test('the ids it asks about are each named once, never its own', () => {
    const refs = snapshotReferences(snapshot());
    expect(refs.users.sort()).toEqual([ADA, BOB].sort());
    expect(refs.labels.sort()).toEqual([BUG, OLD_LABEL].sort());
    expect(refs.issues).not.toContain(ISSUE);
    expect(refs.issues.sort()).toEqual([OTHER, GONE_ISSUE, CHILD].sort());
    expect(refs.cycles).toEqual([CYCLE]);
  });
});

describe('the Trash over time', () => {
  test('its files are kept, each key once', () => {
    expect(snapshotFileKeys(snapshot())).toEqual(['k/1', 'k/2']);
  });

  test('a deleted account takes its watches, stars, reactions and time notes out', () => {
    const forgotten = forgetPersonInSnapshot(snapshot(), BOB);
    expect(forgotten.watchers.map((w) => w.user_id)).toEqual([ADA]);
    expect(forgotten.stars).toEqual([]);
    expect(forgotten.commentReactions.map((r) => r.user_id)).toEqual([ADA]);
    expect(forgotten.timeEntries.find((t) => t.user_id === BOB)?.note).toBeNull();
    expect(forgotten.timeEntries.find((t) => t.user_id === ADA)?.note).toBe('Paired');
    expect(forgotten.comments).toHaveLength(2);
  });

  test('a deleted account takes its voice notes out; its pictures and others’ notes stay', () => {
    const base = snapshot();
    const withVoice: IssueSnapshot = {
      ...base,
      attachments: [
        ...base.attachments,
        { id: 'v1', uploader_id: BOB, storage_key: 'k/v1', content_type: 'audio/webm', bytes: 40 },
        { id: 'v2', uploader_id: ADA, storage_key: 'k/v2', content_type: 'audio/mp4', bytes: 2 },
      ],
    };
    const forgotten = forgetPersonInSnapshot(withVoice, BOB);
    expect(snapshotFileKeys(forgotten)).toEqual(['k/1', 'k/2', 'k/v2']);
    expect(snapshotFileBytes(withVoice)).toBe(42);
    expect(snapshotFileBytes(forgotten)).toBe(2);
  });

  test('days left count down to none, never below', () => {
    const now = new Date('2026-12-26T12:00:00Z');
    const later = (days: number) => new Date(now.getTime() + days * 86_400_000);
    expect(trashDaysLeft(later(TRASH_KEEP_DAYS), now)).toBe(30);
    expect(trashDaysLeft(later(0.5), now)).toBe(1);
    expect(trashDaysLeft(later(-2), now)).toBe(0);
  });

  test('the routes are there, and what they record reads as a sentence', () => {
    expect(contracts['trash.list'].path).toBe('/workspaces/:workspaceId/trash');
    expect(contracts['trash.restore'].method).toBe('POST');
    expect(describeEvent('issue.restored', { key: 'WEB-12', title: 'Checkout fails' })).toContain(
      'WEB-12',
    );
    expect(describeEvent('issue.purged', { key: 'WEB-12' })).toContain('WEB-12');
    expect(describeEvent('trash.emptied', { count: 3 })).toContain('3');
  });

  test('a board hears of an issue brought back, and so does the Trash', () => {
    const event = {
      type: 'issue.created' as const,
      workspaceId: 'w',
      projectId: 'p',
      issueId: 'i',
      actorId: 'a',
    };
    expect(staleKeys(event)).toContainEqual(['trash', 'w']);
    expect(staleKeys({ ...event, type: 'issue.deleted' })).toContainEqual(['trash', 'w']);
  });
});
