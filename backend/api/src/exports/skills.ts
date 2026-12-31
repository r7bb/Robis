import {
  boardSkillRatings,
  boardSkills,
  type Executor,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { SKILL_LEVEL_WORDS, type SkillLevel } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import { onRoster } from '../organization/roster.ts';

/**
 * The board skills matrix in a workspace export: each skill on the list in
 * its order, then each rating by person (whose it is, by id and name, the
 * skill and the level in words), only for people on the roster today, as
 * every member reads the matrix in the app.
 */
export async function skillRows(db: Executor, workspaceId: string) {
  const [skills, ratings] = await Promise.all([
    db
      .select({
        id: boardSkills.id,
        name: boardSkills.name,
        description: boardSkills.description,
        createdAt: boardSkills.createdAt,
      })
      .from(boardSkills)
      .where(eq(boardSkills.workspaceId, workspaceId))
      .orderBy(asc(boardSkills.createdAt), asc(boardSkills.id)),
    db
      .select({
        userId: boardSkillRatings.userId,
        name: users.name,
        skillId: boardSkillRatings.skillId,
        skill: boardSkills.name,
        level: boardSkillRatings.level,
        updatedAt: boardSkillRatings.updatedAt,
      })
      .from(boardSkillRatings)
      .innerJoin(boardSkills, eq(boardSkills.id, boardSkillRatings.skillId))
      .innerJoin(
        workspaceMembers,
        and(
          eq(workspaceMembers.workspaceId, boardSkillRatings.workspaceId),
          eq(workspaceMembers.userId, boardSkillRatings.userId),
        ),
      )
      .innerJoin(users, eq(users.id, boardSkillRatings.userId))
      .where(
        and(eq(boardSkillRatings.workspaceId, workspaceId), onRoster(workspaceId), memberNow()),
      )
      .orderBy(asc(users.name), asc(boardSkillRatings.userId), asc(boardSkills.createdAt)),
  ]);
  return {
    'skills.jsonl': [
      ...skills.map((row) => ({ type: 'skill', ...row })),
      ...ratings.map(({ level, ...row }) => ({
        type: 'rating',
        ...row,
        level: SKILL_LEVEL_WORDS[level as SkillLevel],
      })),
    ],
  };
}
