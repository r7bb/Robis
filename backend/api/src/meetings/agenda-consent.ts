import { type Executor, meetingAgendaItems, motions, recordAudit, type Tx } from '@robis/database';
import {
  CONSENT_MOTION_GONE,
  can,
  consentMotionText,
  isUuid,
  type Locale,
  MOTION_TEXT_MAX,
  type MotionState,
  type Role,
  seatToday,
} from '@robis/shared';
import { and, asc, eq, isNull, notInArray } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { type Actor, assertOpen, type Context, seatActing } from '../motions/common.ts';
import { votingSeats } from '../motions/store.ts';
import { moveMotion } from '../motions/write.ts';
import { seatsOfferedIn } from '../organization/store.ts';
import { lockRunMeeting } from './agenda-run.ts';

/**
 * A meeting's consent agenda: the items marked consent, adopted together
 * by one motion unless a member takes one out to discuss it. Any member
 * who takes part in motions takes an item out, until a motion to adopt
 * the consent agenda stands; in organization mode, the holder of a voting
 * seat moves that motion, whose words Robis writes, and it goes on like
 * any motion. A failed or withdrawn one lets items out again, and another
 * be moved. Each write runs with the meeting locked, so a take-out and a
 * move queue.
 */

/** What the reader may do with the consent agenda. */
export type ConsentViewer = { mayPull: boolean; mayMove: boolean };

/** The motion to adopt the consent agenda, while one stands. */
type StandingMotion = { id: string; state: MotionState };

/**
 * Who may take an item out (a member who takes part in motions, never an
 * agent or a guest) and who may move the consent agenda (that, in
 * organization mode, holding a voting seat today).
 */
export async function consentViewer(
  db: Executor,
  workspaceId: string,
  viewer: { id: string; role: Role; agent: boolean },
): Promise<ConsentViewer> {
  const mayPull = !viewer.agent && can(viewer.role, 'motion:take_part');
  if (!mayPull || !(await seatsOfferedIn(db, workspaceId))) return { mayPull, mayMove: false };
  const held = await votingSeats(db, workspaceId, seatToday());
  return { mayPull, mayMove: held.some((seat) => seat.userId === viewer.id) };
}

/** The meeting's standing motion to adopt its consent agenda, or null. */
export async function standingConsentMotion(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<StandingMotion | null> {
  const [row] = await db
    .select({ id: motions.id, state: motions.state })
    .from(motions)
    .where(
      and(
        eq(motions.workspaceId, workspaceId),
        eq(motions.meetingId, meetingId),
        eq(motions.consentAgenda, true),
        notInArray(motions.state, [...CONSENT_MOTION_GONE]),
      ),
    )
    .limit(1);
  return row ?? null;
}

/** The consent agenda as the agenda answer gives it. */
export function consentSummary(
  items: readonly { consent: boolean; pulledAt: Date | null }[],
  motion: StandingMotion | null,
  viewer: ConsentViewer,
) {
  const consent = items.filter((item) => item.consent);
  return {
    items: consent.length,
    pulled: consent.filter((item) => item.pulledAt !== null).length,
    motionId: motion?.id ?? null,
    motionState: motion?.state ?? null,
    ...viewer,
  };
}

const moved = () =>
  ApiError.conflict(
    'The consent agenda has been moved: discuss the item when the motion is debated',
    'consent_moved',
  );

/**
 * Take a consent item out for discussion. Returns whether it changed: an
 * item already taken out stays as it was, and records nothing again.
 */
export async function pullItem(
  tx: Tx,
  actor: Actor,
  ask: { workspaceId: string; meetingId: string; itemId: string },
): Promise<{ meetingId: string; changed: boolean }> {
  const { workspaceId } = ask;
  const meeting = await lockRunMeeting(tx, workspaceId, ask.meetingId);
  assertOpen(meeting);
  if (!isUuid(ask.itemId)) throw ApiError.notFound('Agenda item not found');
  const [item] = await tx
    .select({
      id: meetingAgendaItems.id,
      title: meetingAgendaItems.title,
      consent: meetingAgendaItems.consent,
      pulledAt: meetingAgendaItems.pulledAt,
    })
    .from(meetingAgendaItems)
    .where(
      and(
        eq(meetingAgendaItems.id, ask.itemId),
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meeting.id),
      ),
    );
  if (!item) throw ApiError.notFound('Agenda item not found');
  if (!item.consent) {
    throw ApiError.conflict('That item is not on the consent agenda', 'not_consent');
  }
  if (item.pulledAt) return { meetingId: meeting.id, changed: false };
  if (await standingConsentMotion(tx, workspaceId, meeting.id)) throw moved();
  await tx
    .update(meetingAgendaItems)
    .set({ pulledBy: actor.id, pulledAt: new Date() })
    .where(
      and(eq(meetingAgendaItems.id, item.id), eq(meetingAgendaItems.workspaceId, workspaceId)),
    );
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.agenda_pulled',
    payload: { title: meeting.title, item: item.title },
  });
  return { meetingId: meeting.id, changed: true };
}

/** The titles of the consent items still on the consent agenda, in order. */
async function consentTitles(tx: Tx, workspaceId: string, meetingId: string) {
  const rows = await tx
    .select({ title: meetingAgendaItems.title })
    .from(meetingAgendaItems)
    .where(
      and(
        eq(meetingAgendaItems.workspaceId, workspaceId),
        eq(meetingAgendaItems.meetingId, meetingId),
        eq(meetingAgendaItems.consent, true),
        isNull(meetingAgendaItems.pulledAt),
      ),
    )
    .orderBy(asc(meetingAgendaItems.position));
  return rows.map((row) => row.title);
}

/**
 * Move the motion to adopt the consent agenda, in the mover's language,
 * through the same write as any motion. Returns the meeting.
 */
export async function moveConsentAgenda(
  tx: Tx,
  actor: Actor,
  ctx: Context & { meetingId: string; seatId?: string | undefined; locale: Locale },
): Promise<string> {
  const { workspaceId } = ctx;
  const meeting = await lockRunMeeting(tx, workspaceId, ctx.meetingId);
  assertOpen(meeting);
  // Whoever may not move a motion hears so before anything about the agenda.
  seatActing(await votingSeats(tx, workspaceId, ctx.today), ctx.viewer, ctx.seatId);
  if (await standingConsentMotion(tx, workspaceId, meeting.id)) throw moved();
  const titles = await consentTitles(tx, workspaceId, meeting.id);
  if (titles.length === 0) {
    throw ApiError.conflict('No items are on the consent agenda', 'consent_empty');
  }
  const text = consentMotionText(titles, ctx.locale);
  if (text.length > MOTION_TEXT_MAX) {
    throw ApiError.conflict(
      `The consent agenda is longer than a motion holds (${MOTION_TEXT_MAX} characters): take some items out of it`,
      'consent_too_long',
    );
  }
  const { seatId, ...rest } = ctx;
  return moveMotion(tx, actor, {
    ...rest,
    ...(seatId ? { seatId } : {}),
    meetingId: meeting.id,
    text,
    consentAgenda: true,
  });
}
