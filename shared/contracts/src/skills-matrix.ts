/**
 * The board skills matrix (organization mode): a workspace's list of the
 * skills a board needs, and each member's own rating of themselves
 * against each one, None, Some or Strong. Owners and admins keep the list;
 * each member rates only themselves. Kept here so the API, the web app and
 * the tests agree on the levels, the limits and how cover is counted.
 */

/** A rating: 0 None, 1 Some, 2 Strong. */
export const SKILL_LEVELS = [0, 1, 2] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

/** Each level in words, as exports and the account copy write it. */
export const SKILL_LEVEL_WORDS = ['none', 'some', 'strong'] as const;
export type SkillLevelWord = (typeof SKILL_LEVEL_WORDS)[number];

/** The level that counts as strong cover. */
const STRONG: SkillLevel = 2;
const SOME: SkillLevel = 1;

/** The most skills one workspace's list holds. */
export const SKILLS_MAX = 30;

/** The longest skill name, in characters. */
export const SKILL_NAME_MAX = 80;

/** The longest description of a skill, in characters. */
export const SKILL_DESCRIPTION_MAX = 200;

/** Changes to the list, and ratings, one person makes in a minute. */
export const SKILL_WRITES_PER_MINUTE = 60;

/**
 * Whom cover is judged against: the people holding a voting seat today,
 * or every member when nobody holds one.
 */
export const SKILL_BOARDS = ['voting_seats', 'everyone'] as const;
export type SkillBoard = (typeof SKILL_BOARDS)[number];

/** How many people rate themselves Strong, Some or None on a skill, and how many have not rated it. */
export type SkillCover = { strong: number; some: number; none: number; unrated: number };

type Rated = { ratings: readonly { skillId: string; level: number }[] };

/** One skill's cover among `people`. */
export function skillCover(skillId: string, people: readonly Rated[]): SkillCover {
  const cover: SkillCover = { strong: 0, some: 0, none: 0, unrated: 0 };
  for (const person of people) {
    const level = person.ratings.find((rating) => rating.skillId === skillId)?.level;
    if (level === undefined) cover.unrated += 1;
    else if (level === STRONG) cover.strong += 1;
    else if (level === SOME) cover.some += 1;
    else cover.none += 1;
  }
  return cover;
}

/** Thin cover: nobody counted rates themselves Strong. */
export function thinCover(cover: SkillCover): boolean {
  return cover.strong === 0;
}

/**
 * The people cover is judged against, and which they are: those holding a
 * voting seat today, or everyone when nobody does.
 */
export function boardOf<P extends { votingSeat: boolean }>(
  people: readonly P[],
): { board: SkillBoard; people: P[] } {
  const holders = people.filter((person) => person.votingSeat);
  return holders.length > 0
    ? { board: 'voting_seats', people: holders }
    : { board: 'everyone', people: [...people] };
}

/** Two names that differ only in case and spacing name one skill. */
export function sameSkillName(a: string, b: string): boolean {
  const flat = (name: string) => name.replace(/\s+/g, ' ').trim().toLocaleLowerCase('en');
  return flat(a) === flat(b);
}
