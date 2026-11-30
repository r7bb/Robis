import { onTriageDuty } from '@robis/shared';
import { and, eq, inArray, isNull, ne } from 'drizzle-orm';
import type { Executor } from './index.ts';
import { users, workspaceMembers } from './schema.ts';

/**
 * Whose week it is on a board's triage rota, as the workspace stands now:
 * only a person still in it who can decide triage (not a guest) can watch, so a turn for someone who left, or an
 * agent, passes to the next on the rota (`onTriageDuty`).
 */
export async function triageWatcher(
  db: Executor,
  workspaceId: string,
  project: { triageRota: readonly string[]; triageRotaFrom: string | null },
  today: string,
): Promise<{ id: string; name: string } | null> {
  if (project.triageRota.length === 0) return null;
  const able = await db
    .select({ id: users.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.userId, [...project.triageRota]),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
        // Only someone who can decide triage watches it: not a guest.
        ne(workspaceMembers.role, 'GUEST'),
      ),
    );
  const byId = new Map(able.map((person) => [person.id, person]));
  const id = onTriageDuty(project.triageRota, project.triageRotaFrom, today, (userId) =>
    byId.has(userId),
  );
  return id ? (byId.get(id) ?? null) : null;
}
