import { type Executor, notifications } from '@robis/database';
import { headsUpOvertaken, type Repeating } from '@robis/shared';
import { and, eq, gte } from 'drizzle-orm';

/**
 * How far back a heads-up can still matter: it goes ten minutes before an
 * occurrence, so one sent longer ago than a day is about a meeting long over.
 */
const LIVE_FOR_MS = 24 * 60 * 60 * 1000;

type Told = { startsAt?: unknown; overtaken?: unknown };

/** A stored payload as an object, or null when it is not one. */
function payloadOf(text: string): Told | null {
  try {
    const value: unknown = JSON.parse(text);
    return value !== null && typeof value === 'object' ? (value as Told) : null;
  } catch {
    return null;
  }
}

/**
 * After a meeting is called off or moved, the heads-ups already told for it
 * that no longer hold say so (`overtaken`), so the inbox stops counting down
 * to a meeting that is not happening then and offers no link to join it.
 * A heads-up for an occurrence the meeting still has is left alone. Runs in
 * the caller's transaction, beside the change itself.
 */
export async function overtakeHeadsUps(
  tx: Executor,
  meeting: Repeating & { id: string; canceledAt: Date | null },
): Promise<void> {
  const told = await tx
    .select({ id: notifications.id, payload: notifications.payload })
    .from(notifications)
    .where(
      and(
        eq(notifications.kind, 'meeting_soon'),
        eq(notifications.entityId, meeting.id),
        gte(notifications.createdAt, new Date(Date.now() - LIVE_FOR_MS)),
      ),
    );

  for (const row of told) {
    const payload = payloadOf(row.payload);
    if (!payload || payload.overtaken) continue;
    const overtaken = headsUpOvertaken(meeting, String(payload.startsAt ?? ''));
    if (!overtaken) continue;
    await tx
      .update(notifications)
      .set({ payload: JSON.stringify({ ...payload, overtaken }) })
      .where(eq(notifications.id, row.id));
  }
}
