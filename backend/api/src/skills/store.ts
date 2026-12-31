import {
  boardSkillRatings,
  boardSkills,
  type Executor,
  memberNow,
  users,
  workspaceMembers,
} from '@robis/database';
import { boardOf, isUuid, type SkillLevel, skillCover, thinCover } from '@robis/shared';
import { and, asc, eq } from 'drizzle-orm';
import { ApiError } from '../errors.ts';
import { votingSeats } from '../motions/store.ts';
import { onRoster } from '../organization/roster.ts';

/**
 * The board skills matrix read for the API (organization mode). Only
 * people on the roster today are listed (members and up, people only, not
 * an observer, not someone who left), each with their own ratings; cover
 * is counted among those holding a voting seat today, or among everyone
 * when nobody holds one. Every query is held to the workspace.
 */

export type SkillRow = typeof boardSkills.$inferSelect;

/** A skill as the API shows it. */
export function skillView(row: SkillRow) {
  return { id: row.id, name: row.name, description: row.description };
}

/** This workspace's skill, or a 404; locked for a change when asked. */
export async function skillIn(
  db: Executor,
  workspaceId: string,
  skillId: string,
  { lock = false }: { lock?: boolean } = {},
): Promise<SkillRow> {
  if (!isUuid(skillId)) throw ApiError.notFound('Skill not found');
  const query = db
    .select()
    .from(boardSkills)
    .where(and(eq(boardSkills.id, skillId), eq(boardSkills.workspaceId, workspaceId)));
  const [row] = lock ? await query.for('update') : await query;
  if (!row) throw ApiError.notFound('Skill not found');
  return row;
}

/** The list, in the order it was added. */
export async function skillsOf(db: Executor, workspaceId: string): Promise<SkillRow[]> {
  return db
    .select()
    .from(boardSkills)
    .where(eq(boardSkills.workspaceId, workspaceId))
    .orderBy(asc(boardSkills.createdAt), asc(boardSkills.id));
}

/** Everyone on the roster today, by name, then by id so two of one name keep their places. */
async function rosterToday(db: Executor, workspaceId: string) {
  return db
    .select({ userId: workspaceMembers.userId, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(and(onRoster(workspaceId), memberNow()))
    .orderBy(asc(users.name), asc(workspaceMembers.userId));
}

async function ratingsIn(db: Executor, workspaceId: string) {
  return db
    .select({
      userId: boardSkillRatings.userId,
      skillId: boardSkillRatings.skillId,
      level: boardSkillRatings.level,
    })
    .from(boardSkillRatings)
    .where(eq(boardSkillRatings.workspaceId, workspaceId));
}

type Rating = { skillId: string; level: SkillLevel };

type MatrixPerson = {
  userId: string;
  name: string;
  votingSeat: boolean;
  ratings: Rating[];
};

/** The matrix as every member reads it, on `today` for who holds a voting seat. */
export async function matrixOf(db: Executor, workspaceId: string, today: string) {
  const [skills, roster, ratings, seats] = await Promise.all([
    skillsOf(db, workspaceId),
    rosterToday(db, workspaceId),
    ratingsIn(db, workspaceId),
    votingSeats(db, workspaceId, today),
  ]);
  const holders = new Set(seats.map((seat) => seat.userId));
  const byPerson = new Map<string, typeof ratings>();
  for (const rating of ratings) {
    byPerson.set(rating.userId, [...(byPerson.get(rating.userId) ?? []), rating]);
  }
  const people: MatrixPerson[] = roster.map(({ userId, name }) => ({
    userId,
    name,
    votingSeat: holders.has(userId),
    ratings: (byPerson.get(userId) ?? []).map(({ skillId, level }) => ({
      skillId,
      level: level as SkillLevel,
    })),
  }));
  const counted = boardOf(people);
  return {
    skills: skills.map((row) => {
      const cover = skillCover(row.id, counted.people);
      return { ...skillView(row), cover, thin: thinCover(cover) };
    }),
    people,
    board: counted.board,
  };
}
