import {
  type AuditRow,
  askSnapshotRebuild,
  assigneesAt,
  type ChainReport,
  type Database,
  eventAt,
  laterColumnEvents,
  nearestSnapshot,
  replayBoardFrom,
  verifyAuditRange,
} from '@robis/database';
import { assigneeSeqs, boardView, unknownColumns, withLaterColumns } from '@robis/shared';

/**
 * A board at a past moment (Rewind, R4): replayed from the audit trail,
 * from the nearest trusted daily snapshot when there is one, and the
 * stretch replayed verified as a stretch of the chain. A column the replay
 * could not know is read from the issue's next move, whose own hash is
 * checked. Nothing is written, unless a snapshot failed its checks: then
 * the board's are asked to be rebuilt.
 */

export type RewindBoardRef = { id: string; key: string; name: string };

type Verify = {
  ok: boolean;
  checked: number;
  broken: { seq: number; eventId: string | null; reason: string; detail: string } | null;
};

/** The range's verdict, or, when it holds, a later event read for a column that was changed. */
function verdictOf(report: ChainReport, altered: AuditRow | null): Verify {
  if (!report.ok || !altered) {
    return { ok: report.ok, checked: report.checked, broken: report.broken };
  }
  return {
    ok: false,
    checked: report.checked,
    broken: {
      seq: altered.seq,
      eventId: altered.id,
      reason: 'altered',
      detail: `Event ${altered.seq} was changed after it was written: its contents no longer match its hash.`,
    },
  };
}

const NOTHING_YET: Verify = { ok: true, checked: 0, broken: null };

export async function rewindBoardAt(
  db: Database,
  workspaceId: string,
  board: RewindBoardRef,
  at: Date,
) {
  const end = await eventAt(db, workspaceId, at);
  if (!end) {
    return {
      board,
      at,
      range: null,
      snapshot: null,
      verify: NOTHING_YET,
      knownFrom: {},
      issues: [],
    };
  }

  const boardId = board.id;
  const { snapshot, use } = await nearestSnapshot(db, {
    workspaceId,
    boardId,
    throughSeq: end.seq,
  });
  if (use === 'rejected') await askSnapshotRebuild(db, { workspaceId, boardId });

  const replay = await replayBoardFrom(db, {
    workspaceId,
    boardId,
    from: snapshot?.replay ?? null,
    throughSeq: end.seq,
  });
  // From the snapshot's event on (the event itself was checked as it was
  // taken up), or the first; at least the moment's own event.
  const fromSeq = Math.min((snapshot?.builtFromSeq ?? 0) + 1, end.seq);
  const range = { fromSeq, toSeq: end.seq };
  const report = await verifyAuditRange(db, workspaceId, { ...range, toHash: end.hash });

  const later = await laterColumnEvents(db, workspaceId, unknownColumns(replay), end.seq);
  const filled = withLaterColumns(replay, later.events);
  const people = await assigneesAt(db, workspaceId, assigneeSeqs(filled));

  return {
    board,
    at,
    range,
    snapshot: snapshot ? { day: snapshot.day, builtFromSeq: snapshot.builtFromSeq } : null,
    verify: verdictOf(report, later.altered),
    ...boardView(filled, people),
  };
}
