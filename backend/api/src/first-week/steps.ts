import {
  auditEvents,
  type Executor,
  issues,
  messages,
  pushSubscriptions,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  type FirstWeekMarks,
  type FirstWeekStep,
  type FirstWeekStepState,
  firstWeekShown,
  firstWeekSteps,
  type Role,
  readFirstWeekMarks,
} from '@robis/shared';
import { and, eq, gte, inArray, sql } from 'drizzle-orm';

/**
 * Your first week's steps, each read from what is already there with one
 * small query, every one kept to this workspace (the device step reads the
 * person's own devices, which belong to no workspace). Nothing is tracked
 * for it besides the marks on the seat (`workspace_members.first_week`).
 *
 * What is read: the seat (when they joined, their bio here, the marks),
 * whether their picture is a photo, who made the workspace, and whether
 * any of their own issue changes, chat messages and push devices exist.
 * No content of any of it leaves this file.
 */

type Who = { workspaceId: string; userId: string };

type Seat = {
  joinedAt: Date;
  createdBy: string;
  hasPhoto: boolean;
  hasBio: boolean;
  marks: FirstWeekMarks;
};

/** Changes to an issue that count as taking it, when it is now assigned to them. */
const TAKING = ['issue.created', 'issue.updated', 'issue.status_changed'];

/** Their seat here, with who made the workspace and whether they have a photo or a line about them. */
async function seatOf(db: Executor, { workspaceId, userId }: Who): Promise<Seat | null> {
  const [row] = await db
    .select({
      joinedAt: workspaceMembers.createdAt,
      createdBy: workspaces.createdBy,
      hasPhoto: sql<boolean>`${users.avatarKind} is not distinct from 'photo'`,
      hasBio: sql<boolean>`coalesce(btrim(${workspaceMembers.bio}), '') <> ''`,
      marks: workspaceMembers.firstWeek,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)))
    .limit(1);
  return row ? { ...row, marks: readFirstWeekMarks(row.marks) } : null;
}

/** Whether a query finds a row at all. */
async function any(query: Promise<unknown[]>): Promise<boolean> {
  return (await query).length > 0;
}

/** Took an issue: assigned it to themselves, filed it to themselves, or moved one of theirs. */
function tookAnIssue(db: Executor, { workspaceId, userId }: Who) {
  return any(
    db
      .select({ one: sql`1` })
      .from(auditEvents)
      .innerJoin(
        issues,
        and(eq(issues.id, auditEvents.entityId), eq(issues.workspaceId, auditEvents.workspaceId)),
      )
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          eq(auditEvents.actorId, userId),
          eq(auditEvents.actorKind, 'human'),
          eq(auditEvents.entityType, 'issue'),
          inArray(auditEvents.eventType, TAKING),
          eq(issues.assigneeId, userId),
        ),
      )
      .limit(1),
  );
}

/** Posted in any of the workspace's chat rooms since joining (all they could have). */
function saidHello(db: Executor, { workspaceId, userId }: Who, joinedAt: Date) {
  return any(
    db
      .select({ one: sql`1` })
      .from(messages)
      .where(
        and(
          eq(messages.workspaceId, workspaceId),
          gte(messages.createdAt, joinedAt),
          eq(messages.authorId, userId),
        ),
      )
      .limit(1),
  );
}

/** Takes pushes on some device of theirs. Devices belong to the person, not to a workspace. */
function hasPushDevice(db: Executor, { userId }: Who) {
  return any(
    db
      .select({ one: sql`1` })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId))
      .limit(1),
  );
}

/**
 * Filed an issue here, by quick capture or any other way: the audit trail
 * keeps the filing even if the issue was deleted since.
 */
function filedAnIssue(db: Executor, { workspaceId, userId }: Who) {
  return any(
    db
      .select({ one: sql`1` })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.workspaceId, workspaceId),
          eq(auditEvents.actorId, userId),
          eq(auditEvents.actorKind, 'human'),
          eq(auditEvents.entityType, 'issue'),
          eq(auditEvents.eventType, 'issue.created'),
        ),
      )
      .limit(1),
  );
}

/** Every step's done state, read side by side. */
async function stepsDone(
  db: Executor,
  who: Who,
  seat: Seat,
): Promise<Record<FirstWeekStep, boolean>> {
  const [issue, chat, push, capture] = await Promise.all([
    tookAnIssue(db, who),
    saidHello(db, who, seat.joinedAt),
    seat.marks.device ? Promise.resolve(true) : hasPushDevice(db, who),
    filedAnIssue(db, who),
  ]);
  return {
    profile: seat.hasPhoto || seat.hasBio,
    board: seat.marks.board,
    issue,
    chat,
    device: seat.marks.device || push,
    capture,
  };
}

export type FirstWeekState = { shown: boolean; steps: FirstWeekStepState[] };

const HIDDEN: FirstWeekState = { shown: false, steps: [] };

/** The list as this person sees it here: hidden for the workspace's maker, after their first days, or once put away. */
export async function firstWeekOf(
  db: Executor,
  who: Who,
  role: Role,
  now = new Date(),
): Promise<FirstWeekState> {
  const seat = await seatOf(db, who);
  if (!seat || !firstWeekShown({ ...seat, userId: who.userId }, now)) return HIDDEN;
  return { shown: true, steps: firstWeekSteps(role, await stepsDone(db, who, seat)) };
}
