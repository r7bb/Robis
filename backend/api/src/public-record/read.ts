import {
  decisionOptions,
  decisions,
  type Executor,
  meetings,
  minutes,
  minutesVersions,
  motions,
  motionTotals,
  motionVotes,
  seats,
} from '@robis/database';
import {
  decisionKey,
  isUuid,
  type MotionMethod,
  minutesStatement,
  PUBLIC_RECORD_LISTED,
  showsBreakdown,
} from '@robis/shared';
import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { decisionVisibleTo } from '../decisions/store.ts';
import type { MinutesRow } from '../minutes/store.ts';

/**
 * The public record (O6) read from the database: what anyone with the
 * page's address may see of one workspace, and nothing else. Every query
 * is held to the workspace, and each reads only the columns the page
 * shows, so a column added to a table later reaches the page only when
 * someone adds it here.
 *
 * Never read here: documents (but the approved minutes' own text, kept in
 * `minutes_versions`), chat, direct messages, people's names or email
 * addresses, a vote's choices beyond what the members' view shows, or
 * anything on a private board.
 */

/**
 * Someone with no account: on no private board, so `decisionVisibleTo`
 * gives what is on no board or on a board that is not private, and
 * nothing a private board kept, even after it was deleted. No account has
 * this id (ids are random), so it matches no board's people.
 */
const NO_ONE = '00000000-0000-0000-0000-000000000000';

/** A decision this workspace decided, on no board or an open one: what the page may show. */
function publicDecision(workspaceId: string): SQL {
  return and(
    eq(decisions.workspaceId, workspaceId),
    ne(decisions.status, 'proposed'),
    isNotNull(decisions.decidedAt),
    isNotNull(decisions.contentHash),
    decisionVisibleTo(NO_ONE),
  )!;
}

const ownerSeat = alias(seats, 'owner_seat');

/** The decisions the page shows, newest decided first, with their options and owning seat. */
export async function publicDecisions(db: Executor, workspaceId: string) {
  const rows = await db
    .select({
      id: decisions.id,
      number: decisions.number,
      title: decisions.title,
      statement: decisions.statement,
      rationale: decisions.rationale,
      confidence: decisions.confidence,
      status: decisions.status,
      decidedAt: decisions.decidedAt,
      contentHash: decisions.contentHash,
      ownerSeat: ownerSeat.name,
    })
    .from(decisions)
    .leftJoin(
      ownerSeat,
      and(eq(ownerSeat.id, decisions.ownerSeatId), eq(ownerSeat.workspaceId, workspaceId)),
    )
    .where(publicDecision(workspaceId))
    .orderBy(desc(decisions.decidedAt), desc(decisions.number))
    .limit(PUBLIC_RECORD_LISTED);
  const ids = rows.map((row) => row.id);
  const options =
    ids.length === 0
      ? []
      : await db
          .select({
            decisionId: decisionOptions.decisionId,
            label: decisionOptions.label,
            chosen: decisionOptions.chosen,
            reason: decisionOptions.reason,
          })
          .from(decisionOptions)
          .where(
            and(
              eq(decisionOptions.workspaceId, workspaceId),
              inArray(decisionOptions.decisionId, ids),
            ),
          )
          .orderBy(asc(decisionOptions.position));
  return rows.map(({ number, decidedAt, contentHash, ...row }) => ({
    ...row,
    key: decisionKey(number),
    decidedAt: decidedAt!,
    contentHash: contentHash!,
    options: options
      .filter((option) => option.decisionId === row.id)
      .map(({ label, chosen, reason }) => ({ label, chosen, reason })),
  }));
}

/** Of these decisions, the ones the page may show, by id with their keys. */
async function shownDecisionKeys(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ id: decisions.id, number: decisions.number })
    .from(decisions)
    .where(and(publicDecision(workspaceId), inArray(decisions.id, ids)));
  return new Map(rows.map((row) => [row.id, decisionKey(row.number)]));
}

/** Whether this decision is on the page. */
export async function decisionShown(
  db: Executor,
  workspaceId: string,
  decisionId: string,
): Promise<boolean> {
  if (!isUuid(decisionId)) return false;
  return (await shownDecisionKeys(db, workspaceId, [decisionId])).size > 0;
}

const moverSeat = alias(seats, 'mover_seat');
const seconderSeat = alias(seats, 'seconder_seat');

type Totals = { yes: number; no: number; abstain: number };

/** The votes' totals and a roll call's votes by seat, for these motions. */
async function votesOf(db: Executor, workspaceId: string, ids: string[]) {
  if (ids.length === 0) return { totals: new Map<string, Totals>(), rollCalls: [] };
  const [totals, rollCalls] = await Promise.all([
    db
      .select({
        motionId: motionTotals.motionId,
        yes: motionTotals.yes,
        no: motionTotals.no,
        abstain: motionTotals.abstain,
      })
      .from(motionTotals)
      .where(and(eq(motionTotals.workspaceId, workspaceId), inArray(motionTotals.motionId, ids))),
    db
      .select({ motionId: motionVotes.motionId, seatName: seats.name, vote: motionVotes.vote })
      .from(motionVotes)
      .innerJoin(seats, and(eq(seats.id, motionVotes.seatId), eq(seats.workspaceId, workspaceId)))
      .where(and(eq(motionVotes.workspaceId, workspaceId), inArray(motionVotes.motionId, ids)))
      .orderBy(asc(seats.name), asc(seats.id)),
  ]);
  return {
    totals: new Map(totals.map(({ motionId, ...counted }) => [motionId, counted])),
    rollCalls,
  };
}

/**
 * What a vote shows: the totals only where the members' view shows them
 * (a roll call, or three votes or more), and a roll call's votes by seat.
 * A secret ballot keeps no choices to show.
 */
function resultOf(
  method: MotionMethod,
  totals: Totals | undefined,
  rollCall: { seatName: string; vote: 'yes' | 'no' | 'abstain' }[],
) {
  const shown = totals !== undefined && showsBreakdown(method, totals);
  return {
    totals: shown ? totals : null,
    tooFew: !shown && method !== 'roll_call',
    rollCall: method === 'roll_call' ? rollCall : null,
  };
}

/** The main motions adopted by a vote, newest first, by seat. */
export async function publicMotions(db: Executor, workspaceId: string) {
  const rows = await db
    .select({
      id: motions.id,
      text: motions.text,
      originalText: motions.originalText,
      method: motions.method,
      decisionId: motions.decisionId,
      closedAt: motions.closedAt,
      meetingTitle: meetings.title,
      meetingStartsAt: meetings.startsAt,
      moverSeat: moverSeat.name,
      seconded: motions.secondedBySeatId,
      seconderSeat: seconderSeat.name,
    })
    .from(motions)
    .innerJoin(
      meetings,
      and(eq(meetings.id, motions.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .leftJoin(
      moverSeat,
      and(eq(moverSeat.id, motions.movedBySeatId), eq(moverSeat.workspaceId, workspaceId)),
    )
    .leftJoin(
      seconderSeat,
      and(eq(seconderSeat.id, motions.secondedBySeatId), eq(seconderSeat.workspaceId, workspaceId)),
    )
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.state, 'adopted'),
        isNull(motions.parentMotionId),
        isNotNull(motions.method),
      ),
    )
    .orderBy(desc(motions.closedAt), desc(motions.createdAt), desc(motions.id))
    .limit(PUBLIC_RECORD_LISTED);
  const ids = rows.map((row) => row.id);
  const decisionIds = rows.flatMap((row) => (row.decisionId ? [row.decisionId] : []));
  const [votes, keys] = await Promise.all([
    votesOf(db, workspaceId, ids),
    shownDecisionKeys(db, workspaceId, decisionIds),
  ]);
  return rows.map((row) => {
    const method = row.method!;
    const rollCall = votes.rollCalls
      .filter((one) => one.motionId === row.id)
      .map(({ seatName, vote }) => ({ seatName, vote }));
    const key = row.decisionId ? keys.get(row.decisionId) : undefined;
    return {
      id: row.id,
      meeting: { title: row.meetingTitle, startsAt: row.meetingStartsAt },
      text: row.text,
      originalText: row.originalText,
      method,
      movedBy: { seatName: row.moverSeat },
      secondedBy: row.seconded ? { seatName: row.seconderSeat } : null,
      ...resultOf(method, votes.totals.get(row.id), rollCall),
      decision: row.decisionId && key ? { id: row.decisionId, key } : null,
      adoptedAt: row.closedAt,
    };
  });
}

/** Minutes approved, with the hash and time the page and its check both need. */
const approvedOnly = and(
  eq(minutes.state, 'approved'),
  isNotNull(minutes.approvedAt),
  isNotNull(minutes.contentHash),
);

/**
 * Approved minutes, newest meeting first: the standing version's text, as
 * approved, its hash and signature, and the statement the signature
 * covers. Never a draft or submitted minutes, whose words are in their
 * document only.
 */
export async function publicMinutes(db: Executor, workspaceId: string) {
  const rows = await db
    .select({
      id: minutes.id,
      version: minutes.version,
      approvedAt: minutes.approvedAt,
      contentHash: minutes.contentHash,
      signature: minutes.signature,
      keyId: minutes.keyId,
      text: minutesVersions.text,
      meetingTitle: meetings.title,
      meetingStartsAt: meetings.startsAt,
    })
    .from(minutes)
    .innerJoin(
      meetings,
      and(eq(meetings.id, minutes.meetingId), eq(meetings.workspaceId, workspaceId)),
    )
    .innerJoin(
      minutesVersions,
      and(
        eq(minutesVersions.minutesId, minutes.id),
        eq(minutesVersions.version, minutes.version),
        eq(minutesVersions.workspaceId, workspaceId),
      ),
    )
    .where(and(eq(minutes.workspaceId, workspaceId), approvedOnly))
    .orderBy(desc(meetings.startsAt), desc(minutes.id))
    .limit(PUBLIC_RECORD_LISTED);
  return rows.map((row) => {
    const approvedAt = row.approvedAt!;
    const contentHash = row.contentHash!;
    return {
      id: row.id,
      meeting: { title: row.meetingTitle, startsAt: row.meetingStartsAt },
      version: row.version,
      approvedAt,
      text: row.text,
      contentHash,
      signature: row.signature && row.keyId ? { value: row.signature, keyId: row.keyId } : null,
      statement: minutesStatement({
        minutesId: row.id,
        version: row.version,
        contentHash,
        approvedAt: approvedAt.toISOString(),
      }),
    };
  });
}

/** This workspace's approved minutes by id, or null for anything not on the page. */
export async function approvedMinutesIn(
  db: Executor,
  workspaceId: string,
  minutesId: string,
): Promise<MinutesRow | null> {
  if (!isUuid(minutesId)) return null;
  const [row] = await db
    .select()
    .from(minutes)
    .where(and(eq(minutes.id, minutesId), eq(minutes.workspaceId, workspaceId), approvedOnly));
  return row ?? null;
}
