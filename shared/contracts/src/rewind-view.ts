import { ISSUE_STATUSES, type IssueStatus } from './domain.ts';
import type { BoardReplay, RewindEvent, RewindField, RewindIssue, RewindValues } from './rewind.ts';

/**
 * What a replayed board (`rewind.ts`) looks like to a reader: the issues
 * that were on it, each with what is known of it, and whoever it was given
 * to named by id, or as a former member once an erasure blanked them.
 */

/** Who an issue was given to, as a reader sees it. */
export type RewindAssignee = { kind: 'person'; id: string } | { kind: 'former' } | null;

export type RewindCard = Omit<Partial<RewindValues>, 'assigneeId'> & {
  id: string;
  key: string | null;
  title: string | null;
  inTriage: boolean;
  assignee?: RewindAssignee;
};

/**
 * Who each assigning event named, by its sequence number: their id, or
 * null when the event's personal fields were erased.
 */
export type AssigneesBySeq = ReadonlyMap<number, string | null>;

/**
 * Whether an issue is shown on the rewound board: not deleted by then, and
 * not waiting in triage. Triage is never shown, to anyone: the live board
 * keeps it from guests, and a past moment keeps it from everyone rather
 * than ask who may file.
 */
const shown = (issue: RewindIssue) => !issue.gone && !issue.inTriage;

/** The sequence numbers of the events naming the people shown issues were given to. */
export function assigneeSeqs(replay: BoardReplay): number[] {
  const seqs = replay.issues.filter(shown).flatMap((issue) => {
    const ref = issue.values.assigneeId;
    return ref ? [ref.seq] : [];
  });
  return [...new Set(seqs)].sort((a, b) => a - b);
}

/** Shown issues whose column the replay does not know. */
export function unknownColumns(replay: BoardReplay): string[] {
  return replay.issues
    .filter((issue) => shown(issue) && issue.values.status === undefined)
    .map((issue) => issue.id);
}

const isStatus = (value: unknown): value is IssueStatus =>
  typeof value === 'string' && (ISSUE_STATUSES as readonly string[]).includes(value);

function fromOf(event: RewindEvent): IssueStatus | null {
  if (event.eventType !== 'issue.status_changed') return null;
  try {
    const payload = typeof event.payload === 'string' ? JSON.parse(event.payload) : event.payload;
    return isStatus(payload?.from) ? payload.from : null;
  } catch {
    return null;
  }
}

/**
 * Columns the replay could not know, from later in the trail: an issue's
 * next move names the column it left, which is the one it was in. Only a
 * move counts; the first later event of each issue is the one asked, so a
 * decline in between (which says nothing of where it was) leaves it unknown.
 * `later` holds, for some issues, their first status-setting event after
 * the replay's end.
 */
export function withLaterColumns(replay: BoardReplay, later: readonly RewindEvent[]): BoardReplay {
  const first = new Map<string, RewindEvent>();
  for (const event of [...later].sort((a, b) => a.seq - b.seq)) {
    if (event.seq > replay.throughSeq && !first.has(event.entityId)) {
      first.set(event.entityId, event);
    }
  }
  const issues = replay.issues.map((issue): RewindIssue => {
    const next = first.get(issue.id);
    const status = next && issue.values.status === undefined ? fromOf(next) : null;
    return status ? { ...issue, values: { ...issue.values, status } } : issue;
  });
  return { ...replay, issues };
}

function assigneeOf(issue: RewindIssue, people: AssigneesBySeq): RewindAssignee | undefined {
  const ref = issue.values.assigneeId;
  if (ref === undefined) return undefined;
  if (ref === null) return null;
  const id = people.get(ref.seq);
  return id ? { kind: 'person', id } : { kind: 'former' };
}

function cardOf(issue: RewindIssue, people: AssigneesBySeq): RewindCard {
  const { assigneeId: _ref, ...values } = issue.values;
  const assignee = assigneeOf(issue, people);
  return {
    id: issue.id,
    key: issue.key,
    title: issue.title,
    inTriage: issue.inTriage,
    ...values,
    ...(assignee === undefined ? {} : { assignee }),
  };
}

/**
 * The board as a reader sees it: the issues on it (not those deleted by
 * then, nor those in triage), by key, and from when each field is known. Titles and columns are
 * known from the board's first event; the rest from the first event that
 * recorded a value of them.
 */
export function boardView(replay: BoardReplay, people: AssigneesBySeq) {
  const issues = replay.issues
    .filter(shown)
    .map((issue) => cardOf(issue, people))
    .sort((a, b) => (a.key ?? a.id).localeCompare(b.key ?? b.id, 'en', { numeric: true }));
  const fromStart: Partial<Record<RewindField | 'title', string>> = replay.startedAt
    ? { title: replay.startedAt, status: replay.startedAt }
    : {};
  return { issues, knownFrom: { ...replay.knownFrom, ...fromStart } };
}
