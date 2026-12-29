import {
  type AuditActor,
  type Executor,
  publishEvent,
  recordAudit,
  socialExtrasOnSql,
  type Tx,
  workspaces,
} from '@robis/database';
import { socialExtrasForMode } from '@robis/shared';
import { and, eq, isNull } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/**
 * The Social extras pack (X6) on the server: stories, a picture a day and
 * its memes, and Different shots behind one owner's switch. See
 * `social-extras.ts` in the contracts for what a stored null means.
 */

/** Whether the pack is on in this workspace; a workspace not found is off. */
async function socialExtrasOnIn(db: Executor, workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ on: socialExtrasOnSql })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row?.on ?? false;
}

/** Refused with 409 `social_extras_off` when the pack is off: what it holds is not here. */
export async function assertSocialExtrasOn(db: Executor, workspaceId: string): Promise<void> {
  if (!(await socialExtrasOnIn(db, workspaceId))) {
    throw ApiError.conflict('Social extras are turned off in this workspace.', 'social_extras_off');
  }
}

/** The owner's switch: on or off, audited, and every open view told to look again. */
export async function setSocialExtras(
  tx: Tx,
  actor: AuditActor,
  workspaceId: string,
  enabled: boolean,
): Promise<void> {
  const [row] = await tx
    .update(workspaces)
    .set({ socialExtras: enabled, updatedAt: new Date() })
    .where(eq(workspaces.id, workspaceId))
    .returning({ id: workspaces.id });
  if (!row) throw ApiError.notFound('Workspace not found');
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'workspace',
    entityId: workspaceId,
    eventType: 'workspace.social_extras',
    payload: { enabled },
  });
}

/**
 * The pack's default for a workspace turning on a mode that is about
 * keeping a record, course mode today and organization mode when it comes:
 * off, unless an owner already chose. Called in the transaction that turns
 * the mode on; says whether it turned the pack off, for that mode's audit
 * event. Organization mode calls this from its own turn-on, as course mode does.
 */
export async function quietSocialExtras(tx: Tx, workspaceId: string): Promise<boolean> {
  const turnedOff = await tx
    .update(workspaces)
    .set({ socialExtras: socialExtrasForMode(null) })
    .where(and(eq(workspaces.id, workspaceId), isNull(workspaces.socialExtras)))
    .returning({ id: workspaces.id });
  return turnedOff.length > 0;
}

/**
 * Open views of the workspace read it and its stories again, so the extras
 * show or go at once: the same event as the stories switch, naming no story.
 */
export async function tellSocialExtrasChanged(db: Executor, workspaceId: string, actorId: string) {
  await publishEvent(db, { type: 'story.changed', workspaceId, storyId: null, actorId });
}
