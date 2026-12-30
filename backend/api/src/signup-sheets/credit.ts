import {
  type AuditActor,
  serviceHours,
  signupEntries,
  signupShifts,
  type Tx,
  users,
  workspaceMembers,
} from '@robis/database';
import { SERVICE_WHAT_MAX } from '@robis/shared';
import { and, asc, eq, inArray, isNull, or } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { onRoster } from '../organization/roster.ts';
import { auditEntry } from '../service-hours/write.ts';
import { type SheetRow, sheetIn } from './store.ts';

/**
 * Crediting a sheet's hours (organization mode): once its day has come,
 * an owner or admin names the sign-ups of those who showed up, and each
 * becomes an approved service hours entry for the sheet's day, the
 * shift's hours, and "<sheet>: <shift>" as what was done, decided by the
 * keeper. Each sign-up is credited once: the moment and the entry made
 * are kept on it, so naming it again changes nothing. The waitlist is
 * never credited, nor anyone no longer on the roster. A keeper's own
 * sign-up is credited as their own logged hours are, approved on entry
 * and shown as logged by a keeper. Each credit is a `service_hours.approved`
 * audit event with the day and the hours only.
 */

type Actor = AuditActor & { id: string };

/** What a credited entry says was done: "Food bank morning: Sorting tins", within the limit. */
function creditedWhat(title: string, label: string): string {
  return `${title}: ${label}`.slice(0, SERVICE_WHAT_MAX).trim();
}

/** The sign-ups named that are on this sheet, with a place, not yet credited. */
function creditable(sheet: SheetRow, signupIds: readonly string[]) {
  return and(
    eq(signupEntries.workspaceId, sheet.workspaceId),
    eq(signupShifts.workspaceId, sheet.workspaceId),
    eq(signupShifts.sheetId, sheet.id),
    inArray(signupEntries.id, [...signupIds]),
    eq(signupEntries.waitlisted, false),
    // Never credited, or credited and those hours since withdrawn.
    or(isNull(signupEntries.creditedAt), isNull(signupEntries.serviceHoursId)),
  );
}

/**
 * Hold the place in the workspace of each person named, shared and in one
 * order, before the sheet: as a sign-up and a leaver's removal take them,
 * so a credit racing a removal either lands before the leaver's hours go
 * (and goes with them) or finds them gone. Returns those still on the
 * roster.
 */
async function holdRoster(tx: Tx, workspaceId: string, memberIds: readonly string[]) {
  if (memberIds.length === 0) return new Set<string>();
  const held = await tx
    .select({ userId: workspaceMembers.userId })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(onRoster(workspaceId), inArray(workspaceMembers.userId, [...memberIds])))
    .orderBy(asc(workspaceMembers.userId))
    .for('share', { of: workspaceMembers });
  return new Set(held.map((row) => row.userId));
}

/** Credit the hours of the sign-ups named; how many were credited now. */
export async function creditSheet(
  tx: Tx,
  actor: Actor,
  asked: { workspaceId: string; sheetId: string; signupIds: readonly string[]; today: string },
): Promise<number> {
  const first = await sheetIn(tx, asked.workspaceId, asked.sheetId);
  const named = await tx
    .select({ memberId: signupEntries.memberId })
    .from(signupEntries)
    .innerJoin(signupShifts, eq(signupShifts.id, signupEntries.shiftId))
    .where(creditable(first, asked.signupIds));
  const roster = await holdRoster(
    tx,
    asked.workspaceId,
    named.map((row) => row.memberId),
  );
  const sheet = await sheetIn(tx, asked.workspaceId, asked.sheetId, { lock: 'update' });
  if (sheet.heldOn > asked.today) {
    throw ApiError.conflict('Hours are credited once the sheet’s day has come', 'not_yet');
  }
  const rows = await tx
    .select({
      id: signupEntries.id,
      memberId: signupEntries.memberId,
      quarters: signupShifts.quarters,
      label: signupShifts.label,
    })
    .from(signupEntries)
    .innerJoin(signupShifts, eq(signupShifts.id, signupEntries.shiftId))
    .where(creditable(sheet, asked.signupIds))
    .orderBy(asc(signupEntries.id))
    .for('update', { of: signupEntries });
  let credited = 0;
  for (const row of rows) {
    if (!roster.has(row.memberId)) continue;
    const now = new Date();
    const [entry] = await tx
      .insert(serviceHours)
      .values({
        workspaceId: sheet.workspaceId,
        memberId: row.memberId,
        servedOn: sheet.heldOn,
        quarters: row.quarters,
        what: creditedWhat(sheet.title, row.label),
        status: 'approved',
        decidedBy: actor.id,
        decidedAt: now,
      })
      .returning();
    await tx
      .update(signupEntries)
      .set({ creditedAt: now, serviceHoursId: entry!.id })
      .where(and(eq(signupEntries.id, row.id), eq(signupEntries.workspaceId, sheet.workspaceId)));
    await auditEntry(tx, actor, entry!, {
      eventType: 'service_hours.approved',
      extra: { fromSignupSheet: true },
    });
    credited += 1;
  }
  return credited;
}
