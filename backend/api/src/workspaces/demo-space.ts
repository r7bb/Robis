import {
  type AuditActor,
  recordAudit,
  spaceFollows,
  spaces,
  spaceThreads,
  type Tx,
} from '@robis/database';
import { DEMO_WORKSPACE } from '@robis/shared';

/**
 * The demo's space, followed by its maker, with its threads written as
 * theirs: a question waiting for an answer and a tip. Nobody else is in a
 * demo, so nobody is told.
 */
export async function addDemoSpace(
  tx: Tx,
  actor: AuditActor,
  owner: { id: string },
  workspaceId: string,
) {
  const { name, description, threads } = DEMO_WORKSPACE.space;
  const [space] = await tx
    .insert(spaces)
    .values({ workspaceId, name, description, createdBy: owner.id })
    .returning({ id: spaces.id });
  await tx.insert(spaceFollows).values({ workspaceId, spaceId: space!.id, userId: owner.id });
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'space',
    entityId: space!.id,
    eventType: 'space.created',
    payload: { name },
  });
  for (const thread of threads) {
    const [made] = await tx
      .insert(spaceThreads)
      .values({ workspaceId, spaceId: space!.id, authorId: owner.id, ...thread })
      .returning({ id: spaceThreads.id });
    await recordAudit(tx, actor, {
      workspaceId,
      entityType: 'space_thread',
      entityId: made!.id,
      eventType: 'space.thread_created',
      payload: { kind: thread.kind, space: name },
    });
  }
}
