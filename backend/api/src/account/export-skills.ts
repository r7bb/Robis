import { boardSkillRatings, boardSkills, type Executor, workspaces } from '@robis/database';
import { SKILL_LEVEL_WORDS, type SkillLevel } from '@robis/shared';
import { asc, eq } from 'drizzle-orm';

/** More than any one person rates (30 skills a workspace); a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * Your own ratings in skills matrices, in your copy: the workspace, the
 * skill and the level you gave yourself, and when. Other people's ratings
 * are theirs, and stay out.
 */
export async function skillRatingsOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      skill: boardSkills.name,
      level: boardSkillRatings.level,
      updatedAt: boardSkillRatings.updatedAt,
    })
    .from(boardSkillRatings)
    .innerJoin(boardSkills, eq(boardSkills.id, boardSkillRatings.skillId))
    .innerJoin(workspaces, eq(workspaces.id, boardSkillRatings.workspaceId))
    .where(eq(boardSkillRatings.userId, userId))
    .orderBy(asc(workspaces.name), asc(boardSkills.createdAt))
    .limit(ROWS_MAX);
  return rows.map(({ level, ...row }) => ({
    ...row,
    level: SKILL_LEVEL_WORDS[level as SkillLevel],
  }));
}
