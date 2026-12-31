import { type BoardFieldLike, keptFieldValue } from './board-fields.ts';
import { isUuid } from './uuid.ts';

/**
 * The Trash: a deleted issue waits here for `TRASH_KEEP_DAYS`, whole, so a
 * member can bring it back; after that it is gone for good.
 *
 * What is kept is a snapshot of the issue's row and of the rows that hang
 * off it and would go with it: its comments (with their mentions and
 * reactions), files, labels, watchers, stars, waiting-on and related
 * links, customer requests, time logged, chat thread links, pull requests,
 * import marks, its values for its board's own fields and the risks it
 * reduces, and which issues were its sub-issues or its copies.
 * Each row is kept as Postgres wrote it (`to_jsonb`), column names and all.
 *
 * Bringing one back keeps what still makes sense: a label, person, cycle,
 * milestone or other issue that has gone since is left out, rather than
 * the whole restore failing. Deciding that is here, pure, so it is tested
 * without a database; reading what still stands, and writing, is the
 * API's.
 */

/** How long a deleted issue waits in the Trash before it is gone for good. */
export const TRASH_KEEP_DAYS = 30;

const DAY_MS = 86_400_000;

/** The most the Trash lists at once, newest first. */
export const TRASH_SHOWN_MAX = 200;

/** One row as Postgres wrote it: column names as keys. */
export type SnapshotRow = Readonly<Record<string, unknown>>;

/** Everything a deleted issue took with it. */
export type IssueSnapshot = {
  version: 1;
  issue: SnapshotRow;
  comments: readonly SnapshotRow[];
  commentMentions: readonly SnapshotRow[];
  commentReactions: readonly SnapshotRow[];
  attachments: readonly SnapshotRow[];
  labels: readonly SnapshotRow[];
  watchers: readonly SnapshotRow[];
  stars: readonly SnapshotRow[];
  blocks: readonly SnapshotRow[];
  relations: readonly SnapshotRow[];
  customerRequests: readonly SnapshotRow[];
  timeEntries: readonly SnapshotRow[];
  threadLinks: readonly SnapshotRow[];
  pullRequests: readonly SnapshotRow[];
  imports: readonly SnapshotRow[];
  /** Its values for its board's own fields; absent from copies taken before boards had them. */
  fieldValues?: readonly SnapshotRow[];
  /** The mails it was filed from or answered by (email in); absent from older copies. */
  emailMessages?: readonly SnapshotRow[];
  /** Its links to the risks it reduces; absent from copies taken before risks had them. */
  riskLinks?: readonly SnapshotRow[];
  /** Its sub-issues, left standing on their own when it went. */
  subIssueIds: readonly string[];
  /** Issues marked copies of it, unmarked when it went. */
  duplicateIds: readonly string[];
};

/** The snapshot's lists of rows, by name. */
export const SNAPSHOT_LISTS = [
  'comments',
  'commentMentions',
  'commentReactions',
  'attachments',
  'labels',
  'watchers',
  'stars',
  'blocks',
  'relations',
  'customerRequests',
  'timeEntries',
  'threadLinks',
  'pullRequests',
  'imports',
  'fieldValues',
  'emailMessages',
  'riskLinks',
] as const;
export type SnapshotList = (typeof SNAPSHOT_LISTS)[number];

const str = (row: SnapshotRow, column: string): string | null => {
  const value = row[column];
  return typeof value === 'string' ? value : null;
};

/** The ids a snapshot points at, by kind: what the API looks up before it restores. */
export type SnapshotReferences = {
  users: string[];
  labels: string[];
  issues: string[];
  cycles: string[];
  milestones: string[];
  /** Its board's own status it was in. */
  states: string[];
  releases: string[];
  customers: string[];
  threads: string[];
  requestForms: string[];
  /** Its board's own fields it had values for. */
  fields: string[];
  /** The risks it reduced. */
  risks: string[];
};

const unique = (values: readonly (string | null)[]) => [
  ...new Set(values.filter((v): v is string => v !== null)),
];

/** Every other row a snapshot points at, so the API can ask which still stand. */
export function snapshotReferences(snapshot: IssueSnapshot): SnapshotReferences {
  const { issue } = snapshot;
  const issueId = str(issue, 'id');
  const linked = [
    ...snapshot.blocks.flatMap((b) => [str(b, 'blocker_id'), str(b, 'blocked_id')]),
    ...snapshot.relations.flatMap((r) => [str(r, 'low_id'), str(r, 'high_id')]),
  ].filter((id) => id !== issueId);
  return {
    users: unique([
      str(issue, 'assignee_id'),
      str(issue, 'delegate_id'),
      str(issue, 'created_by'),
      ...snapshot.comments.flatMap((c) => [str(c, 'author_id'), str(c, 'pinned_by')]),
      ...snapshot.commentMentions.map((m) => str(m, 'user_id')),
      ...snapshot.commentReactions.map((r) => str(r, 'user_id')),
      ...snapshot.attachments.map((a) => str(a, 'uploader_id')),
      ...snapshot.watchers.map((w) => str(w, 'user_id')),
      ...snapshot.stars.map((s) => str(s, 'user_id')),
      ...snapshot.timeEntries.map((t) => str(t, 'user_id')),
      ...snapshot.threadLinks.map((t) => str(t, 'linked_by')),
      ...(snapshot.riskLinks ?? []).map((r) => str(r, 'linked_by')),
      // A person field's value is a person's id: asked about with the rest.
      ...(snapshot.fieldValues ?? []).map((v) =>
        typeof v.value === 'string' && isUuid(v.value) ? v.value : null,
      ),
    ]),
    labels: unique(snapshot.labels.map((l) => str(l, 'label_id'))),
    issues: unique([
      str(issue, 'parent_id'),
      str(issue, 'duplicate_of_id'),
      ...linked,
      ...snapshot.subIssueIds,
      ...snapshot.duplicateIds,
    ]),
    cycles: unique([str(issue, 'cycle_id')]),
    milestones: unique([str(issue, 'milestone_id')]),
    states: unique([str(issue, 'state_id')]),
    releases: unique([str(issue, 'release_id')]),
    customers: unique(snapshot.customerRequests.map((r) => str(r, 'customer_id'))),
    threads: unique(snapshot.threadLinks.map((t) => str(t, 'thread_id'))),
    requestForms: unique([str(issue, 'request_form_id')]),
    fields: unique((snapshot.fieldValues ?? []).map((v) => str(v, 'field_id'))),
    risks: unique((snapshot.riskLinks ?? []).map((r) => str(r, 'risk_id'))),
  };
}

/**
 * What still stands when an issue comes back, as the API found it in the
 * issue's own workspace (and, for cycles and milestones, its own board).
 */
export type RestoreFacts = {
  /** Who is bringing it back: the filer, if the filer's account has gone. */
  restorerId: string;
  /** Accounts that still exist, deleted or not: authors keep their words. */
  users: ReadonlySet<string>;
  /**
   * Accounts that exist and were never deleted. What a deleted account
   * leaves behind as a person (reactions, links it made, notes on its time)
   * stays erased, even if the issue was in the Trash when it went.
   */
  liveUsers: ReadonlySet<string>;
  /** People (or agents) still members of the workspace. */
  members: ReadonlySet<string>;
  labels: ReadonlySet<string>;
  /** Other issues still in the workspace. */
  issues: ReadonlySet<string>;
  /** The parent, if it may hold it again: still on the same board. */
  parentAllowed: boolean;
  /** Sub-issues that may be re-attached: same board, no parent since, not above it. */
  freeSubIssues: ReadonlySet<string>;
  /** Copies still unmarked, that may be marked copies of it again. */
  freeDuplicates: ReadonlySet<string>;
  /** Cycles of its board not over yet. */
  openCycles: ReadonlySet<string>;
  milestones: ReadonlySet<string>;
  /** Its board's own statuses still there. */
  states: ReadonlySet<string>;
  /** Releases still to ship, or shipped before it was deleted. */
  releases: ReadonlySet<string>;
  customers: ReadonlySet<string>;
  threads: ReadonlySet<string>;
  requestForms: ReadonlySet<string>;
  /** Its board's own fields still there, as they are now. */
  fields: ReadonlyMap<string, BoardFieldLike>;
  /** Risks still in the register with room for one more issue (`RISK_ISSUES_MAX`). */
  risks: ReadonlySet<string>;
};

/** The rows to write back, table by table, and the links to mend on other issues. */
export type RestorePlan = {
  issue: SnapshotRow;
  lists: Record<SnapshotList, SnapshotRow[]>;
  reattachSubIssues: string[];
  remarkDuplicates: string[];
};

const keepIf = (row: SnapshotRow, column: string, still: ReadonlySet<string>) => {
  const id = str(row, column);
  return id === null || still.has(id) ? null : { [column]: null };
};

/** The issue's own row, with each reference that has gone since cleared. */
function restoredIssue(issue: SnapshotRow, facts: RestoreFacts): SnapshotRow {
  const creator = str(issue, 'created_by');
  return {
    ...issue,
    ...keepIf(issue, 'assignee_id', facts.members),
    ...keepIf(issue, 'delegate_id', facts.members),
    ...(facts.parentAllowed ? null : { parent_id: null }),
    ...keepIf(issue, 'duplicate_of_id', facts.issues),
    ...keepIf(issue, 'cycle_id', facts.openCycles),
    ...keepIf(issue, 'milestone_id', facts.milestones),
    ...keepIf(issue, 'state_id', facts.states),
    ...keepIf(issue, 'release_id', facts.releases),
    ...keepIf(issue, 'request_form_id', facts.requestForms),
    ...(creator && facts.users.has(creator) ? null : { created_by: facts.restorerId }),
  };
}

/** Only the rows whose `columns` all point at something still there. */
function standing(
  rows: readonly SnapshotRow[],
  checks: readonly (readonly [string, ReadonlySet<string>])[],
): SnapshotRow[] {
  return rows.filter((row) =>
    checks.every(([column, still]) => {
      const id = str(row, column);
      return id !== null && still.has(id);
    }),
  );
}

/** A link between two issues comes back when the other one is still here. */
function linksBack(
  rows: readonly SnapshotRow[],
  sides: readonly [string, string],
  issueId: string | null,
  facts: RestoreFacts,
): SnapshotRow[] {
  return rows.filter((row) =>
    sides.every((side) => {
      const id = str(row, side);
      return id !== null && (id === issueId || facts.issues.has(id));
    }),
  );
}

/**
 * Its values for fields its board still has, as each field is now: a
 * choice taken off since goes, and a person no longer a member is left out.
 */
function fieldValuesBack(rows: readonly SnapshotRow[], facts: RestoreFacts): SnapshotRow[] {
  return rows.flatMap((row) => {
    const field = facts.fields.get(str(row, 'field_id') ?? '');
    const value = field ? keptFieldValue(field, row.value) : null;
    if (!field || value === null) return [];
    if (field.kind === 'person' && !(typeof value === 'string' && facts.members.has(value))) {
      return [];
    }
    return [{ ...row, value }];
  });
}

/**
 * Decide what comes back with an issue: every row whose references still
 * stand, references that may be cleared cleared, and the rest left out.
 * Comments come back whole while their author's account exists (it always
 * does: an account deleted keeps its row, renamed); a pinned-by that has
 * gone is cleared. Files come back with their comment.
 */
export function planRestore(snapshot: IssueSnapshot, facts: RestoreFacts): RestorePlan {
  const issueId = str(snapshot.issue, 'id');
  const comments = standing(snapshot.comments, [['author_id', facts.users]]).map((c) => ({
    ...c,
    ...keepIf(c, 'pinned_by', facts.users),
  }));
  const commentIds = new Set(comments.map((c) => str(c, 'id')).filter((id) => id !== null));
  const byWhom = (row: SnapshotRow) => ({ ...row, ...keepIf(row, 'created_by', facts.users) });
  const onKeptComment = (row: SnapshotRow) => {
    const id = str(row, 'comment_id');
    return id === null || commentIds.has(id);
  };
  return {
    issue: restoredIssue(snapshot.issue, facts),
    lists: {
      comments,
      commentMentions: standing(snapshot.commentMentions, [
        ['comment_id', commentIds],
        ['user_id', facts.users],
      ]),
      commentReactions: standing(snapshot.commentReactions, [
        ['comment_id', commentIds],
        ['user_id', facts.liveUsers],
      ]),
      attachments: snapshot.attachments
        .filter(onKeptComment)
        .map((a) => ({ ...a, ...keepIf(a, 'uploader_id', facts.users) })),
      labels: standing(snapshot.labels, [['label_id', facts.labels]]),
      watchers: standing(snapshot.watchers, [['user_id', facts.members]]),
      stars: standing(snapshot.stars, [['user_id', facts.members]]),
      blocks: linksBack(snapshot.blocks, ['blocker_id', 'blocked_id'], issueId, facts).map(byWhom),
      relations: linksBack(snapshot.relations, ['low_id', 'high_id'], issueId, facts).map(byWhom),
      customerRequests: standing(snapshot.customerRequests, [['customer_id', facts.customers]]).map(
        byWhom,
      ),
      // The time stays, as it does on a live issue; a deleted account's note does not.
      timeEntries: standing(snapshot.timeEntries, [['user_id', facts.users]]).map((row) => {
        const user = str(row, 'user_id');
        return user !== null && facts.liveUsers.has(user) ? row : { ...row, note: null };
      }),
      threadLinks: standing(snapshot.threadLinks, [
        ['thread_id', facts.threads],
        ['linked_by', facts.liveUsers],
      ]),
      pullRequests: [...snapshot.pullRequests],
      // An import mark belongs to the board it was imported on.
      imports: snapshot.imports.filter(
        (row) => str(row, 'project_id') === str(snapshot.issue, 'project_id'),
      ),
      fieldValues: fieldValuesBack(snapshot.fieldValues ?? [], facts),
      // A mail mark belongs to the board that took the mail, as an import mark does.
      emailMessages: (snapshot.emailMessages ?? []).filter(
        (row) => str(row, 'project_id') === str(snapshot.issue, 'project_id'),
      ),
      // A risk still there and not full takes it back; who linked it only while their account stands.
      riskLinks: standing(snapshot.riskLinks ?? [], [['risk_id', facts.risks]]).map((row) => ({
        ...row,
        ...keepIf(row, 'linked_by', facts.liveUsers),
      })),
    },
    reattachSubIssues: snapshot.subIssueIds.filter((id) => facts.freeSubIssues.has(id)),
    remarkDuplicates: snapshot.duplicateIds.filter((id) => facts.freeDuplicates.has(id)),
  };
}

/** The stored files a snapshot keeps, to remove once it is gone for good. */
export function snapshotFileKeys(snapshot: IssueSnapshot): string[] {
  return unique(snapshot.attachments.map((a) => str(a, 'storage_key')));
}

/**
 * A snapshot with one person's own marks taken out, as deleting their
 * account takes them out of the live tables: their watches, stars and
 * reactions go, the notes on time they logged, any person field naming
 * them, and the voice notes they recorded (a recording is their voice).
 * Their comments stay, as they do on issues not in the Trash; the files
 * of what goes are for the caller to remove (see `snapshotFileKeys`).
 */
export function forgetPersonInSnapshot(snapshot: IssueSnapshot, userId: string): IssueSnapshot {
  const notTheirs = (row: SnapshotRow) => str(row, 'user_id') !== userId;
  const notTheirVoice = (row: SnapshotRow) =>
    str(row, 'uploader_id') !== userId || !(str(row, 'content_type') ?? '').startsWith('audio/');
  return {
    ...snapshot,
    attachments: snapshot.attachments.filter(notTheirVoice),
    watchers: snapshot.watchers.filter(notTheirs),
    stars: snapshot.stars.filter(notTheirs),
    commentReactions: snapshot.commentReactions.filter(notTheirs),
    timeEntries: snapshot.timeEntries.map((t) => (notTheirs(t) ? t : { ...t, note: null })),
    // A person field naming them is cleared, as on live issues.
    fieldValues: (snapshot.fieldValues ?? []).filter((v) => v.value !== userId),
    // The risk links they made stay, no longer saying by whom.
    riskLinks: (snapshot.riskLinks ?? []).map((r) =>
      str(r, 'linked_by') === userId ? { ...r, linked_by: null } : r,
    ),
  };
}

/** Bytes the files a snapshot keeps take, as the Trash counts them against storage. */
export function snapshotFileBytes(snapshot: IssueSnapshot): number {
  return snapshot.attachments.reduce(
    (sum, file) => sum + (typeof file.bytes === 'number' ? file.bytes : 0),
    0,
  );
}

/** Whole days left before an item is gone for good, never below zero. */
export function trashDaysLeft(purgeAfter: Date, now: Date): number {
  return Math.max(0, Math.ceil((purgeAfter.getTime() - now.getTime()) / DAY_MS));
}
