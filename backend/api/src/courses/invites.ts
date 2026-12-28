import {
  courseInstructors,
  courseTeams,
  holdLock,
  type Tx,
  type workspaceInvitations,
  workspaceMembers,
} from '@robis/database';
import { COURSE_INVITATION_DAYS, type Role } from '@robis/shared';
import { and, count, eq, isNull, sql } from 'drizzle-orm';
import { senderStillStands } from '../routes/invitation-helpers.ts';

/**
 * Invitations into a team a course made ("Form teams"). Nobody who teaches
 * the course has a seat in the team, so such an invitation stands on the
 * course, not on whoever sent it: while the team is linked to the course
 * that made it, for 30 days. It only ever offers a member's place, and the
 * first person to join a team nobody is in yet becomes its owner, so the
 * team is the students' own from the start; never someone who teaches the
 * course, who would then own the team they are meant to observe.
 */

type Invitation = typeof workspaceInvitations.$inferSelect;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whether a course invitation is past its days. */
function courseInvitationLapsed(createdAt: Date, now = new Date()): boolean {
  return now.getTime() - createdAt.getTime() >= COURSE_INVITATION_DAYS * DAY_MS;
}

/**
 * The place someone accepting takes, or null when the invitation no longer
 * stands: for a course invitation, the course's word; otherwise its
 * sender's.
 */
export async function joiningRole(
  tx: Tx,
  invitation: Invitation,
  joinerId: string,
): Promise<Role | null> {
  if (!invitation.courseId) {
    return (await senderStillStands(tx, invitation)) ? invitation.role : null;
  }
  if (!(await courseInvitationStands(tx, invitation, invitation.courseId))) return null;
  return courseJoinRole(tx, invitation, invitation.courseId, joinerId);
}

/** Whether the team is still linked to the course that made the invitation, within its days. */
async function courseInvitationStands(tx: Tx, invitation: Invitation, courseId: string) {
  if (invitation.role !== 'MEMBER' || courseInvitationLapsed(invitation.createdAt)) return false;
  const [row] = await tx
    .select({ one: sql<number>`1` })
    .from(courseTeams)
    .where(
      and(
        eq(courseTeams.workspaceId, invitation.workspaceId),
        eq(courseTeams.courseId, courseId),
        eq(courseTeams.state, 'linked'),
      ),
    )
    .limit(1);
  return Boolean(row);
}

/**
 * The place someone joining a course's team takes: its owner's when nobody
 * is in the team yet and they do not teach the course; a member's
 * otherwise. The team is marked as joined.
 */
async function courseJoinRole(
  tx: Tx,
  invitation: Invitation,
  courseId: string,
  joinerId: string,
): Promise<Role> {
  await holdLock(tx, `course-team-owner:${invitation.workspaceId}`);
  // Joined once, the team is its people's for good: never removed as one
  // nobody joined, even if everyone later leaves.
  await tx
    .update(courseTeams)
    .set({ joinedAt: new Date() })
    .where(
      and(
        eq(courseTeams.workspaceId, invitation.workspaceId),
        eq(courseTeams.courseId, courseId),
        isNull(courseTeams.joinedAt),
      ),
    );
  const [members] = await tx
    .select({ n: count() })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.workspaceId, invitation.workspaceId));
  if ((members?.n ?? 0) > 0) return invitation.role;
  const [teaches] = await tx
    .select({ one: sql<number>`1` })
    .from(courseInstructors)
    .where(and(eq(courseInstructors.courseId, courseId), eq(courseInstructors.userId, joinerId)))
    .limit(1);
  return teaches ? invitation.role : 'OWNER';
}
