import {
  type AuditActor,
  type Executor,
  meetingAgendaItems,
  meetings,
  recordAudit,
  type Tx,
} from '@robis/database';
import { type AgendaStep, isUuid } from '@robis/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * Running a meeting's agenda as the meeting goes: the chair starts the
 * first item, moves on item by item, and finishes, each item keeping when
 * it started and ended. The times come from the database's clock, one
 * reading per step (`now()` holds for the whole transaction), so an item
 * ends at the very moment the next one starts. At most one item runs at
 * a time, which the database holds too (`meeting_agenda_items_one_running`).
 */

/** The meeting as a step needs it, locked so two steps queue. */
type RunMeeting = {
  id: string;
  title: string;
  organizerId: string | null;
  canceledAt: Date | null;
};

/** The meeting in this workspace, locked for update, or a 404. */
export async function lockRunMeeting(
  db: Executor,
  workspaceId: string,
  meetingId: string,
): Promise<RunMeeting> {
  if (!isUuid(meetingId)) throw ApiError.notFound('Meeting not found');
  const [meeting] = await db
    .select({
      id: meetings.id,
      title: meetings.title,
      organizerId: meetings.organizerId,
      canceledAt: meetings.canceledAt,
    })
    .from(meetings)
    .where(and(eq(meetings.id, meetingId), eq(meetings.workspaceId, workspaceId)))
    .for('update');
  if (!meeting) throw ApiError.notFound('Meeting not found');
  return meeting;
}

type RunItem = { id: string; startedAt: Date | null; endedAt: Date | null };

/** What one step does: the item to end, the item to start, or every time cleared. */
type StepPlan = { end: string | null; start: string | null; reset: boolean };

const notRunning = () =>
  ApiError.conflict('No agenda item is running; start the agenda first', 'agenda_not_running');

/** What `action` does to these items, in order, or the refusal it meets. */
function planStep(items: readonly RunItem[], action: AgendaStep): StepPlan {
  if (items.length === 0) {
    throw ApiError.conflict('This meeting has no agenda items to run', 'agenda_empty');
  }
  if (action === 'reset') return { end: null, start: null, reset: true };
  const running = items.find((item) => item.startedAt && !item.endedAt) ?? null;
  if (action === 'start') {
    if (items.some((item) => item.startedAt)) {
      throw ApiError.conflict(
        'The agenda has already started; start it again to clear its times',
        'agenda_running',
      );
    }
    return { end: null, start: items[0]?.id ?? null, reset: false };
  }
  if (!running) throw notRunning();
  if (action === 'finish') return { end: running.id, start: null, reset: false };
  const upNext = items.find((item) => !item.startedAt) ?? null;
  return { end: running.id, start: upNext?.id ?? null, reset: false };
}

/**
 * Take one step through the agenda, inside the caller's transaction with
 * the meeting locked; audited as `meeting.agenda_step` with the meeting's
 * title and the step, never an item's words.
 */
export async function stepAgenda(
  tx: Tx,
  actor: AuditActor,
  change: { workspaceId: string; meeting: RunMeeting; action: AgendaStep },
) {
  const { workspaceId, meeting, action } = change;
  const ofMeeting = and(
    eq(meetingAgendaItems.workspaceId, workspaceId),
    eq(meetingAgendaItems.meetingId, meeting.id),
  );
  const items = await tx
    .select({
      id: meetingAgendaItems.id,
      startedAt: meetingAgendaItems.startedAt,
      endedAt: meetingAgendaItems.endedAt,
    })
    .from(meetingAgendaItems)
    .where(ofMeeting)
    .orderBy(asc(meetingAgendaItems.position));
  const plan = planStep(items, action);

  if (plan.reset) {
    await tx.update(meetingAgendaItems).set({ startedAt: null, endedAt: null }).where(ofMeeting);
  }
  // Ended first: the next one may run only once this one does not.
  if (plan.end) {
    await tx
      .update(meetingAgendaItems)
      .set({ endedAt: sql`now()` })
      .where(and(ofMeeting, eq(meetingAgendaItems.id, plan.end)));
  }
  if (plan.start) {
    await tx
      .update(meetingAgendaItems)
      .set({ startedAt: sql`now()`, endedAt: null })
      .where(and(ofMeeting, eq(meetingAgendaItems.id, plan.start)));
  }

  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'meeting',
    entityId: meeting.id,
    eventType: 'meeting.agenda_step',
    payload: { title: meeting.title, action },
  });
}
