import { randomInt } from 'node:crypto';
import {
  type AuditActor,
  channels,
  type Executor,
  recordAudit,
  type Tx,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { DEFAULT_THEME, slugify } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/** The room every new workspace is born with. */
const DEFAULT_CHANNEL_NAME = 'general';

/** Numbered slugs tried before a random ending: `name`, `name-2`, ... `name-5`. */
const NUMBERED_TRIES = 5;
/** Random endings tried after those; a clash among 36^6 is already unlikely. */
const RANDOM_TRIES = 5;
const RANDOM_LETTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

const randomEnding = () =>
  Array.from({ length: 6 }, () => RANDOM_LETTERS[randomInt(RANDOM_LETTERS.length)]).join('');

/**
 * Find a free slug: the name, then `-2` up to `-5`, then a random ending.
 * Counting on alone ran out once a name was common: every demo workspace
 * is called the same, and a visitor's sandbox makes one each. The unique
 * index is still the real guarantee; this only avoids surfacing a conflict.
 */
async function availableSlug(db: Executor, base: string): Promise<string> {
  const root = base || 'workspace';
  const numbered = Array.from({ length: NUMBERED_TRIES }, (_, i) =>
    i === 0 ? root : `${root}-${i + 1}`,
  );
  const random = Array.from({ length: RANDOM_TRIES }, () => `${root}-${randomEnding()}`);

  for (const candidate of [...numbered, ...random]) {
    const [taken] = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.slug, candidate))
      .limit(1);

    if (!taken) return candidate;
  }

  throw ApiError.conflict('Could not derive a unique slug; please supply one', 'slug_exhausted');
}

/**
 * Make a workspace with its owner and its #general channel, audited. Shared
 * by the create route, the demo workspace (C5) and a course's teams. A
 * course's team is made with no owner (`owner: false`): its maker, the
 * instructor, has no seat in it, and the first student to join owns it.
 */
export async function insertWorkspace(
  tx: Tx,
  actor: AuditActor,
  userId: string,
  input: { name: string; slug?: string; demo?: boolean; owner?: boolean },
) {
  const slug = input.slug ?? (await availableSlug(tx, slugify(input.name)));

  const [created] = await tx
    .insert(workspaces)
    .values({
      name: input.name,
      slug,
      createdBy: userId,
      demo: input.demo ?? false,
      // The Social extras pack starts off (X6): a new workspace says one
      // thing, and an owner turns the extras on. Older ones stay null, "as before".
      socialExtras: false,
      // Named here rather than left to the column default, so the default
      // theme has one home (shared/contracts) even if the two drift apart.
      theme: DEFAULT_THEME,
    })
    .onConflictDoNothing({ target: workspaces.slug })
    .returning();

  if (!created) throw ApiError.conflict('That workspace slug is taken', 'slug_taken');

  // Creating a workspace you cannot administer would be useless, so the
  // owner membership is part of the same transaction, not a follow-up call.
  if (input.owner !== false) {
    await tx.insert(workspaceMembers).values({ workspaceId: created.id, userId, role: 'OWNER' });
  }

  /*
   * Every workspace starts with somewhere to talk.
   *
   * Without this the shell opens on an empty centre column and the first
   * thing a new owner has to do is guess that chat needs a room created
   * first. In the same transaction as the workspace, so there is no state
   * where one exists without the other.
   */
  await tx.insert(channels).values({
    workspaceId: created.id,
    name: DEFAULT_CHANNEL_NAME,
    topic: 'Anything that does not belong anywhere else.',
    createdById: userId,
  });

  await recordAudit(tx, actor, {
    workspaceId: created.id,
    entityType: 'workspace',
    entityId: created.id,
    eventType: 'workspace.created',
    payload: { name: created.name, slug: created.slug, ...(created.demo ? { demo: true } : {}) },
  });

  return created;
}
