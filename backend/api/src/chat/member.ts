import {
  chatIdentities,
  type Database,
  memberNow,
  projectRowVisibleTo,
  projects,
  twoFactor,
  users,
  workspaceMembers,
} from '@robis/database';
import { type ChatProvider, TERMS_VERSION } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';

/**
 * Who someone in Slack or Discord is in Robis, and the board the admin
 * chose: shared by filing an issue and recording a decision from there, so
 * both ask exactly the same of the person and the board.
 */

/** Who asked there, as both paths read them. */
type Someone = {
  workspaceId: string;
  provider: ChatProvider;
  externalId: string;
  defaultProjectId: string | null;
};

export const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

/**
 * The member someone there is linked to, with what they may do and what
 * they have settled; null if not linked or gone.
 */
export async function linkedMember(db: Database, asker: Someone) {
  const [row] = await db
    .select({
      userId: chatIdentities.userId,
      role: workspaceMembers.role,
      kind: users.kind,
      deletedAt: users.deletedAt,
      termsVersion: users.termsVersion,
      avatarKind: users.avatarKind,
      avatarRef: users.avatarRef,
      hasTwoFactor: sql<boolean>`exists (select 1 from ${twoFactor} where ${twoFactor.userId} = ${users.id} and ${twoFactor.confirmedAt} is not null)`,
    })
    .from(chatIdentities)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, chatIdentities.workspaceId),
        eq(workspaceMembers.userId, chatIdentities.userId),
        memberNow(),
      ),
    )
    .innerJoin(users, eq(users.id, chatIdentities.userId))
    .where(
      and(
        eq(chatIdentities.workspaceId, asker.workspaceId),
        eq(chatIdentities.provider, asker.provider),
        eq(chatIdentities.externalId, asker.externalId),
      ),
    );
  if (!row || row.deletedAt) return null;
  return {
    userId: row.userId,
    role: row.role,
    kind: row.kind,
    hasAgreed: row.termsVersion === TERMS_VERSION,
    // Both halves, as a session counts a picture.
    hasAvatar: row.avatarKind !== null && row.avatarRef !== null,
    hasTwoFactor: Boolean(row.hasTwoFactor),
  };
}

/**
 * The board `/robis new` files on, and a recorded decision is about: chosen, in this workspace, open, and one
 * the member may read: a private board they are not on (board-access.ts)
 * is answered as no board at all, never by its name.
 */
export async function boardFor(db: Database, asker: Someone, memberId: string) {
  if (!asker.defaultProjectId) return null;
  const [project] = await db
    .select({
      id: projects.id,
      name: projects.name,
      triageEnabled: projects.triageEnabled,
      archived: projects.archived,
    })
    .from(projects)
    .where(
      and(
        eq(projects.id, asker.defaultProjectId),
        eq(projects.workspaceId, asker.workspaceId),
        projectRowVisibleTo(memberId),
      ),
    );
  return project ?? null;
}
