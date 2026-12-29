import { ISSUE_STATUSES, type IssueStatus } from './domain.ts';

/**
 * Rewind (R2): a board as it was at a past moment, rebuilt from the audit
 * trail alone. Pure: it takes the board's events, oldest first, and an
 * optional earlier state (a daily snapshot) to go on from, and says which
 * issues were there, in which column, under which title, and the values of
 * their enumerated fields where the trail recorded them.
 *
 * What the trail knows: titles and columns from the beginning (every issue
 * event names its title, and a move names the column either side), labels
 * from the first change of them, and since `issue.updated` started carrying
 * values (R1) the rest. A field the trail never recorded for an issue is left
 * out of its `values`, never guessed: absent means unknown, null means none.
 *
 * A person given an issue is not copied into the state: it holds the
 * sequence number of the event that named them, whose personal fields
 * (`audit-redaction.ts`) say who, until an erasure blanks them. A snapshot
 * built from this state therefore holds nobody's id.
 */

/** The fields Rewind replays besides title and whether the issue was there. */
export const REWIND_FIELDS = [
  'status',
  'stateId',
  'priority',
  'assigneeId',
  'delegateId',
  'dueOn',
  'estimateMinutes',
  'estimatePoints',
  'cycleId',
  'milestoneId',
  'releaseId',
  'parentId',
  'typeId',
  'position',
  'labels',
] as const;
export type RewindField = (typeof REWIND_FIELDS)[number];

/**
 * The fields an issue event's `values` may carry in its hashed payload: all
 * of the above but the assignee, who is named only in the personal fields
 * beside it (null, for nobody, may be written here), and labels, which their
 * own event names. Title is there too, when an edit changed it.
 */
export const RECORDED_VALUE_FIELDS = [
  'title',
  'status',
  'stateId',
  'priority',
  'assigneeId',
  'delegateId',
  'dueOn',
  'estimateMinutes',
  'estimatePoints',
  'cycleId',
  'milestoneId',
  'releaseId',
  'parentId',
  'typeId',
  'position',
] as const;
export type RecordedValueField = (typeof RECORDED_VALUE_FIELDS)[number];

/** The personal field an issue event may keep beside it: who it was given to. */
export const ASSIGNEE_PERSONAL_FIELD = 'assigneeId';

/** Who an issue was given to: the event whose personal fields name them, or nobody. */
export type AssigneeRef = { seq: number } | null;

export type RewindValues = {
  status: IssueStatus;
  stateId: string | null;
  priority: string;
  assigneeId: AssigneeRef;
  delegateId: string | null;
  dueOn: string | null;
  estimateMinutes: number | null;
  estimatePoints: number | null;
  cycleId: string | null;
  milestoneId: string | null;
  releaseId: string | null;
  parentId: string | null;
  typeId: string | null;
  position: string | null;
  labels: string[];
};

export type RewindIssue = {
  id: string;
  key: string | null;
  title: string | null;
  /** Deleted or purged by this point (a restore brings it back). */
  gone: boolean;
  /** Waiting in the triage inbox rather than on the board. */
  inTriage: boolean;
  /** What is known of its fields; a field left out is unknown. */
  values: Partial<RewindValues>;
};

export type BoardReplay = {
  boardId: string;
  /** The last workspace sequence number applied; 0 before any. */
  throughSeq: number;
  /** When the board's first event happened, if any has. */
  startedAt: string | null;
  /** For each field, when the trail first recorded a value of it on this board. */
  knownFrom: Partial<Record<RewindField, string>>;
  /** Every issue the trail has named on this board, by id order. */
  issues: RewindIssue[];
};

/** One audit event, as Rewind reads it. */
export type RewindEvent = {
  seq: number;
  /** ISO time it was written. */
  at: string;
  entityType: string;
  entityId: string;
  eventType: string;
  /** The stored payload: JSON text, or already parsed. */
  payload: string | Record<string, unknown>;
};

/** Where to stop: at a sequence number, a moment, or whichever comes first. */
export type RewindUntil = { seq?: number; at?: string };

export function emptyReplay(boardId: string): BoardReplay {
  return { boardId, throughSeq: 0, startedAt: null, knownFrom: {}, issues: [] };
}

type Payload = Record<string, unknown>;

function parsed(payload: RewindEvent['payload']): Payload {
  if (typeof payload !== 'string') return payload;
  try {
    const value: unknown = JSON.parse(payload);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Payload) : {};
  } catch {
    // A payload that is not JSON (an old or damaged row) says nothing.
    return {};
  }
}

const isStatus = (value: unknown): value is IssueStatus =>
  typeof value === 'string' && (ISSUE_STATUSES as readonly string[]).includes(value);
const textOrNull = (value: unknown) => (typeof value === 'string' ? value : null);
const numberOrNull = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const isText = (value: unknown) => typeof value === 'string';
const isNumberOrNone = (value: unknown) => value === null || numberOrNull(value) !== null;
const isTextOrNone = (value: unknown) => value === null || typeof value === 'string';

/** What each recorded field may hold; an id, a day or a position otherwise. */
const READABLE: Partial<Record<RecordedValueField, (value: unknown) => boolean>> = {
  status: isStatus,
  title: isText,
  priority: isText,
  estimateMinutes: isNumberOrNone,
  estimatePoints: isNumberOrNone,
  // Only nobody is ever written for the assignee here; a person is personal.
  assigneeId: (value) => value === null,
};

/** One recorded value, checked for its kind; undefined when it cannot be read. */
function readValue(field: RecordedValueField, value: unknown): unknown {
  const readable = READABLE[field] ?? isTextOrNone;
  return readable(value) ? value : undefined;
}

/** What an event says the issue's fields are now, as a partial set of values. */
function recordedValues(event: RewindEvent, payload: Payload): Partial<RewindValues> {
  const values =
    payload.values && typeof payload.values === 'object' ? (payload.values as Payload) : {};
  const read = Object.fromEntries(
    RECORDED_VALUE_FIELDS.filter((field) => field !== 'title' && field in values)
      .map((field) => [field, readValue(field, values[field])] as const)
      .filter(([, value]) => value !== undefined),
  ) as Partial<RewindValues>;
  const personal = Array.isArray(payload.personal) ? payload.personal : [];
  const assigned = personal.includes(ASSIGNEE_PERSONAL_FIELD)
    ? { assigneeId: { seq: event.seq } }
    : {};
  return { ...read, ...assigned, ...statusOf(event.eventType, payload) };
}

/** The column an event puts the issue in, by its kind, before any values (R1). */
function statusOf(eventType: string, payload: Payload): Partial<RewindValues> {
  if (eventType === 'issue.status_changed' && isStatus(payload.to)) return { status: payload.to };
  if (eventType === 'issue.triage_declined' || eventType === 'issue.triage_duplicate') {
    return { status: 'CANCELED' };
  }
  // Filed since values are recorded (R1): with no labels, those it is filed
  // with following in their own event.
  if (eventType === 'issue.created' && payload.values && typeof payload.values === 'object') {
    return { labels: [] };
  }
  if (eventType === 'issue.labels_changed' && Array.isArray(payload.labels)) {
    const names = payload.labels.filter((name): name is string => typeof name === 'string');
    return { labels: [...names].sort() };
  }
  return {};
}

function blankIssue(id: string): RewindIssue {
  return { id, key: null, title: null, gone: false, inTriage: false, values: {} };
}

/** Whether, and how, an issue event moves it in or out of the board. */
function presenceOf(eventType: string, payload: Payload, issue: RewindIssue): RewindIssue {
  switch (eventType) {
    case 'issue.created':
      return { ...issue, gone: false, inTriage: payload.triage === true };
    case 'issue.restored':
      return { ...issue, gone: false };
    case 'issue.deleted':
    case 'issue.purged':
      return { ...issue, gone: true };
    case 'issue.triage_accepted':
    case 'issue.triage_declined':
    case 'issue.triage_duplicate':
      return { ...issue, inTriage: false };
    default:
      return issue;
  }
}

/** An issue after one of its own events, given the values the event recorded. */
function applyIssueEvent(
  issue: RewindIssue,
  event: RewindEvent,
  payload: Payload,
  values: Partial<RewindValues>,
): RewindIssue {
  const edited = payload.values && typeof payload.values === 'object' ? payload.values : {};
  const title = textOrNull((edited as Payload).title) ?? textOrNull(payload.title) ?? issue.title;
  const placed = presenceOf(event.eventType, payload, issue);
  return {
    ...placed,
    key: textOrNull(payload.key) ?? issue.key,
    title,
    values: { ...placed.values, ...values },
  };
}

/**
 * The issues a board's own event changes: those in a status that was
 * removed go to their category's own, and those waiting in triage go onto
 * the board when triage is turned off.
 */
function applyBoardEvent(
  issues: Iterable<RewindIssue>,
  event: RewindEvent,
  payload: Payload,
): RewindIssue[] {
  const all = [...issues];
  if (event.eventType === 'board_state.deleted' && typeof payload.stateId === 'string') {
    return all
      .filter((issue) => issue.values.stateId === payload.stateId)
      .map((issue) => ({ ...issue, values: { ...issue.values, stateId: null } }));
  }
  if (event.eventType === 'project.updated' && numberOrNull(payload.leftTriage)) {
    return all.filter((issue) => issue.inTriage).map((issue) => ({ ...issue, inTriage: false }));
  }
  return [];
}

/** First seen for each field a set of values names. */
function widenKnown(
  knownFrom: BoardReplay['knownFrom'],
  values: Partial<RewindValues>,
  at: string,
): BoardReplay['knownFrom'] {
  const fresh = (Object.keys(values) as RewindField[]).filter((field) => !knownFrom[field]);
  if (fresh.length === 0) return knownFrom;
  return { ...knownFrom, ...Object.fromEntries(fresh.map((field) => [field, at])) };
}

function reached(event: RewindEvent, until: RewindUntil): boolean {
  if (until.seq !== undefined && event.seq > until.seq) return true;
  return until.at !== undefined && Date.parse(event.at) > Date.parse(until.at);
}

/**
 * One event applied to the working copy of a replay's issues. Returns the
 * values it recorded, for when each field became known.
 */
function applyEvent(
  issues: Map<string, RewindIssue>,
  boardId: string,
  event: RewindEvent,
): Partial<RewindValues> {
  const payload = parsed(event.payload);
  if (event.entityType === 'project' && event.entityId === boardId) {
    for (const issue of applyBoardEvent(issues.values(), event, payload)) {
      issues.set(issue.id, issue);
    }
  }
  if (event.entityType !== 'issue') return {};
  const values = recordedValues(event, payload);
  const before = issues.get(event.entityId) ?? blankIssue(event.entityId);
  issues.set(event.entityId, applyIssueEvent(before, event, payload, values));
  return values;
}

const byId = (a: RewindIssue, b: RewindIssue) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The board after its events, from `from` (a snapshot) or from nothing, up
 * to `until`. Events already inside `from`, or about another board, are
 * passed over; events must come oldest first. Neither input is changed.
 */
export function replayBoard(input: {
  boardId: string;
  events: readonly RewindEvent[];
  from?: BoardReplay;
  until?: RewindUntil;
}): BoardReplay {
  const start = input.from ?? emptyReplay(input.boardId);
  const until = input.until ?? {};
  // A working copy, local to this call: the states in it are replaced, never edited.
  const issues = new Map(start.issues.map((issue) => [issue.id, issue]));
  let { knownFrom, startedAt, throughSeq } = start;

  for (const event of input.events) {
    if (event.seq <= start.throughSeq) continue;
    if (reached(event, until)) break;
    throughSeq = event.seq;
    startedAt ??= event.at;
    const values = applyEvent(issues, input.boardId, event);
    knownFrom = widenKnown(knownFrom, values, event.at);
  }

  return {
    boardId: input.boardId,
    // Stopped at a sequence number, the state holds for everything up to it.
    throughSeq: Math.max(throughSeq, until.seq ?? 0),
    startedAt,
    knownFrom,
    issues: [...issues.values()].sort(byId),
  };
}
