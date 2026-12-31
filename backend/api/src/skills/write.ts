import {
  type AuditActor,
  boardSkillRatings,
  boardSkills,
  recordAudit,
  type Tx,
} from '@robis/database';
import { SKILLS_MAX, type SkillLevel, sameSkillName } from '@robis/shared';
import { and, eq, sql } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { holdMembership } from '../service-hours/write.ts';
import { type SkillRow, skillIn, skillsOf } from './store.ts';

/**
 * Changes to the board skills matrix (organization mode). Owners and
 * admins keep the list: add, rename, describe and take off skills, at
 * most SKILLS_MAX, one name once whatever its case. Each member rates only
 * themselves; the routes never take whose rating it is. The trail names
 * the skill, never anyone's rating of it.
 */

type Actor = AuditActor & { id: string };

type NewSkill = { name: string; description?: string | null };

/** Adds and renames in one workspace wait for each other, so the limit and the names hold. */
async function holdList(tx: Tx, workspaceId: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('board-skills'), hashtext(${workspaceId}))`,
  );
}

function trail(tx: Tx, actor: Actor, row: SkillRow, eventType: string) {
  return recordAudit(tx, actor, {
    workspaceId: row.workspaceId,
    entityType: 'board_skill',
    entityId: row.id,
    eventType,
    payload: { name: row.name },
  });
}

const full = () => ApiError.conflict(`The list holds at most ${SKILLS_MAX} skills`, 'skills_full');

const taken = () => ApiError.conflict('That skill is already on the list', 'skill_exists');

/** Add one skill to the end of the list. */
export async function addSkill(
  tx: Tx,
  actor: Actor,
  workspaceId: string,
  input: NewSkill,
): Promise<SkillRow> {
  await holdList(tx, workspaceId);
  const list = await skillsOf(tx, workspaceId);
  if (list.length >= SKILLS_MAX) throw full();
  if (list.some((row) => sameSkillName(row.name, input.name))) throw taken();
  const [row] = await tx
    .insert(boardSkills)
    .values({
      workspaceId,
      name: input.name,
      description: input.description ?? null,
      createdBy: actor.id,
    })
    .returning();
  if (!row) throw new Error('board_skills insert returned no row');
  await trail(tx, actor, row, 'skill.added');
  return row;
}

/** The skills of `input` not on the list yet, nor named twice in it, in their order. */
function freshOf(list: readonly SkillRow[], input: readonly NewSkill[]): NewSkill[] {
  return input.reduce<NewSkill[]>((kept, skill) => {
    const named = (other: { name: string }) => sameSkillName(other.name, skill.name);
    return list.some(named) || kept.some(named) ? kept : [...kept, skill];
  }, []);
}

/**
 * Add several skills at once, in their order: those already on the list
 * are passed over, and no more than the list has room for are added.
 * Answers how many were added; a list with no room for any is refused.
 */
export async function addSkills(
  tx: Tx,
  actor: Actor,
  workspaceId: string,
  input: readonly NewSkill[],
): Promise<number> {
  await holdList(tx, workspaceId);
  const list = await skillsOf(tx, workspaceId);
  const fresh = freshOf(list, input);
  if (fresh.length === 0) return 0;
  const room = SKILLS_MAX - list.length;
  if (room <= 0) throw full();
  const adding = fresh.slice(0, room);
  // One statement: clock_timestamp() moves on row by row, so the order holds.
  const rows = await tx
    .insert(boardSkills)
    .values(
      adding.map((skill) => ({
        workspaceId,
        name: skill.name,
        description: skill.description ?? null,
        createdBy: actor.id,
      })),
    )
    .returning();
  await recordAudit(tx, actor, {
    workspaceId,
    entityType: 'board_skills',
    entityId: workspaceId,
    eventType: 'skill.batch_added',
    payload: { count: rows.length },
  });
  return rows.length;
}

/** Rename a skill, or change its description; everyone's ratings stay with it. */
export async function changeSkill(
  tx: Tx,
  actor: Actor,
  ctx: { workspaceId: string; skillId: string; input: Partial<NewSkill> },
): Promise<SkillRow> {
  await holdList(tx, ctx.workspaceId);
  const before = await skillIn(tx, ctx.workspaceId, ctx.skillId, { lock: true });
  const { name, description } = ctx.input;
  if (name !== undefined) {
    const list = await skillsOf(tx, ctx.workspaceId);
    if (list.some((row) => row.id !== before.id && sameSkillName(row.name, name))) throw taken();
  }
  const [row] = await tx
    .update(boardSkills)
    .set({
      ...(name === undefined ? {} : { name }),
      ...(description === undefined ? {} : { description }),
    })
    .where(eq(boardSkills.id, before.id))
    .returning();
  if (!row) throw ApiError.notFound('Skill not found');
  await trail(tx, actor, row, 'skill.changed');
  return row;
}

/** Take a skill off the list; everyone's ratings of it go with it. */
export async function removeSkill(
  tx: Tx,
  actor: Actor,
  ctx: { workspaceId: string; skillId: string },
): Promise<void> {
  const row = await skillIn(tx, ctx.workspaceId, ctx.skillId, { lock: true });
  await tx.delete(boardSkills).where(eq(boardSkills.id, row.id));
  await trail(tx, actor, row, 'skill.removed');
}

/** Rate yourself on a skill, or take your rating off with null. Only ever the actor's own. */
export async function rateSkill(
  tx: Tx,
  actor: Actor,
  ctx: { workspaceId: string; skillId: string; level: SkillLevel | null },
): Promise<SkillLevel | null> {
  // The membership row first, as forgetSkillRatings takes it: someone
  // removed at the same moment finds no rating left behind.
  if (!(await holdMembership(tx, ctx.workspaceId, actor.id, 'share'))) {
    throw ApiError.notFound('Workspace not found');
  }
  // Held, so a skill taken off at the same moment is a 404, not a broken key.
  const skill = await skillIn(tx, ctx.workspaceId, ctx.skillId, { lock: true });
  const mine = and(eq(boardSkillRatings.skillId, skill.id), eq(boardSkillRatings.userId, actor.id));
  if (ctx.level === null) {
    await tx.delete(boardSkillRatings).where(mine);
  } else {
    await tx
      .insert(boardSkillRatings)
      .values({
        skillId: skill.id,
        workspaceId: ctx.workspaceId,
        userId: actor.id,
        level: ctx.level,
      })
      .onConflictDoUpdate({
        target: [boardSkillRatings.skillId, boardSkillRatings.userId],
        set: { level: ctx.level, updatedAt: sql`now()` },
      });
  }
  await trail(tx, actor, skill, 'skill.rated');
  return ctx.level;
}

/**
 * Someone leaving or removed takes their ratings with them, so nothing of
 * theirs waits to show again if they ever come back.
 */
export async function forgetSkillRatings(tx: Tx, workspaceId: string, userId: string) {
  await holdMembership(tx, workspaceId, userId, 'update');
  await tx
    .delete(boardSkillRatings)
    .where(
      and(eq(boardSkillRatings.workspaceId, workspaceId), eq(boardSkillRatings.userId, userId)),
    );
}
