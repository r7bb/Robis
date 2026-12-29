import {
  type AuditRow,
  askSnapshotRebuild,
  assigneesAt,
  type BoardSnapshotRebuildJob,
  boardEventsBetween,
  type ChainReport,
  type Database,
  eventAt,
  isBoardEvent,
  laterColumnEvents,
  nearestSnapshot,
  replayBoardFrom,
  type SnapshotRebuildAsk,
  verifyAuditRange,
} from '@robis/database';
import { assigneeSeqs, boardView, unknownColumns, withLaterColumns } from '@robis/shared';

/**
 * A board at a past moment (Rewind, R4): replayed from the audit trail,
 * from the nearest trusted daily snapshot when there is one, and the
 * stretch replayed verified as a stretch of the chain, its newest
 * `VERIFY_EVENTS_MAX` events at most. A column the replay could not know
 * is read from the issue's next move, whose own hash is checked. Nothing
 * is written, unless a snapshot failed its checks: then the board's are
 * asked to be rebuilt.
 *
 * Workspace-wide facts (where in the workspace's trail the stretch lies,
 * how many events it holds, a break in another board's event) go only to
 * readers of the audit trail.
 */

/**
 * The most events of the trail one rewind checks: a board rewound with no
 * snapshot behind it would otherwise walk the workspace's whole trail.
 * Past it, the newest are checked and the verdict says it is partial.
 */
export const VERIFY_EVENTS_MAX = 20_000;

export type RewindBoardRef = { id: string; key: string; name: string };

export type RewindOptions = {
  /** Whether the reader may read the audit trail (`audit:read`). */
  auditReader: boolean;
  /** The most events of the trail checked; `VERIFY_EVENTS_MAX` unless a test says less. */
  verifyMax?: number;
  /** How a rebuild is asked for, with the caller's cooldown; straight to the queue by default. */
  askRebuild?: (job: BoardSnapshotRebuildJob) => Promise<SnapshotRebuildAsk>;
};

type Broken = { seq: number | null; eventId: string | null; reason: string; detail: string };

type Verify = {
  ok: boolean;
  complete: boolean;
  checked: number | null;
  boardEvents: number;
  broken: Broken | null;
};

/** Said of a break a reader without the audit trail may not be shown. */
const ELSEWHERE =
  'An event elsewhere in the workspace’s trail did not verify, so this moment may not be as it was. People who can read the audit trail can see which.';

/** The range's verdict, or, when it holds, a later event read for a column that was changed. */
function verdictOf(report: ChainReport, altered: AuditRow | null): Pick<Verify, 'ok' | 'broken'> {
  if (!report.ok || !altered) return { ok: report.ok, broken: report.broken };
  return {
    ok: false,
    broken: {
      seq: altered.seq,
      eventId: altered.id,
      reason: 'altered',
      detail: `Event ${altered.seq} was changed after it was written: its contents no longer match its hash.`,
    },
  };
}

/** The verdict as a reader without the audit trail sees it: a break named only if it is this board's. */
async function shownToBoardReader(
  db: Database,
  board: { workspaceId: string; boardId: string },
  verify: Verify,
): Promise<Verify> {
  const { broken } = verify;
  const ofBoard = broken?.eventId
    ? await isBoardEvent(db, { ...board, eventId: broken.eventId })
    : false;
  const shown =
    broken && !ofBoard
      ? { seq: null, eventId: null, reason: broken.reason, detail: ELSEWHERE }
      : broken;
  return { ...verify, checked: null, broken: shown };
}

/** The stretch to check: from `startSeq`, or only the newest `max` events of it. */
function rangeToCheck(startSeq: number, endSeq: number, max: number) {
  const fromSeq = Math.max(startSeq, endSeq - max + 1);
  return { fromSeq, toSeq: endSeq, complete: fromSeq === startSeq };
}

const NOTHING_YET: Verify = { ok: true, complete: true, checked: 0, boardEvents: 0, broken: null };

export async function rewindBoardAt(
  db: Database,
  workspaceId: string,
  board: RewindBoardRef,
  at: Date,
  options: RewindOptions,
) {
  const end = await eventAt(db, workspaceId, at);
  if (!end) {
    const verify = options.auditReader ? NOTHING_YET : { ...NOTHING_YET, checked: null };
    return { board, at, range: null, snapshot: null, verify, knownFrom: {}, issues: [] };
  }

  const boardId = board.id;
  const { snapshot, use } = await nearestSnapshot(db, {
    workspaceId,
    boardId,
    throughSeq: end.seq,
  });
  if (use === 'rejected') {
    const ask = options.askRebuild ?? ((job) => askSnapshotRebuild(db, job));
    await ask({ workspaceId, boardId });
  }

  const replay = await replayBoardFrom(db, {
    workspaceId,
    boardId,
    from: snapshot?.replay ?? null,
    throughSeq: end.seq,
  });
  // From the snapshot's event on (the event itself was checked as it was
  // taken up), or the first; at least the moment's own event.
  const startSeq = Math.min((snapshot?.builtFromSeq ?? 0) + 1, end.seq);
  const { complete, ...range } = rangeToCheck(
    startSeq,
    end.seq,
    options.verifyMax ?? VERIFY_EVENTS_MAX,
  );
  const report = await verifyAuditRange(db, workspaceId, { ...range, toHash: end.hash });

  const later = await laterColumnEvents(db, workspaceId, unknownColumns(replay), end.seq);
  const filled = withLaterColumns(replay, later.events);
  const people = await assigneesAt(db, workspaceId, assigneeSeqs(filled));
  const boardEvents = await boardEventsBetween(db, {
    workspaceId,
    boardId,
    afterSeq: 0,
    throughSeq: end.seq,
  });
  const verify: Verify = {
    ...verdictOf(report, later.altered),
    complete,
    checked: report.checked,
    boardEvents,
  };

  const view = boardView(filled, people);
  if (options.auditReader) {
    const shownSnapshot = snapshot && { day: snapshot.day, builtFromSeq: snapshot.builtFromSeq };
    return { board, at, range, snapshot: shownSnapshot, verify, ...view };
  }
  return {
    board,
    at,
    range: null,
    snapshot: snapshot && { day: snapshot.day, builtFromSeq: null },
    verify: await shownToBoardReader(db, { workspaceId, boardId }, verify),
    ...view,
  };
}
