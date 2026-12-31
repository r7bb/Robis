import { type SkillCover, type SkillLevel, skillCover } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The skills matrix's words and sums without React: a level in words, a
 * person's rating of a skill, who the filter shows, each skill's cover
 * among them, and the board template in the reader's language.
 */

/** Who the matrix shows: voting seat holders only, or every member. */
export type SkillsFilter = 'voting_seats' | 'everyone';

type Rated = { ratings: readonly { skillId: string; level: SkillLevel }[] };

/** A level in words, "Strong", in the reader's language. */
export function levelWords(level: SkillLevel, locale: Locale = 'en'): string {
  return translate(locale, `skills.level.${level}`);
}

/** Someone's rating of a skill, or null when they have not rated it. */
export function ratingOf(person: Rated, skillId: string): SkillLevel | null {
  return person.ratings.find((rating) => rating.skillId === skillId)?.level ?? null;
}

/** The people the filter keeps; everyone when nobody holds a voting seat. */
export function peopleShown<P extends { votingSeat: boolean }>(
  people: readonly P[],
  filter: SkillsFilter,
): P[] {
  const holders = people.filter((person) => person.votingSeat);
  return filter === 'voting_seats' && holders.length > 0 ? holders : [...people];
}

/** Each skill's cover among the people shown, by skill id. */
export function coverAmong(
  skills: readonly { id: string }[],
  people: readonly Rated[],
): Map<string, SkillCover> {
  return new Map(skills.map((skill) => [skill.id, skillCover(skill.id, people)]));
}

/** "2 strong, 1 some". */
export function coverWords(cover: SkillCover, locale: Locale = 'en'): string {
  return translate(locale, 'skills.cover.counts', { strong: cover.strong, some: cover.some });
}

/** The board template's skills, in the order offered. */
const TEMPLATE = [
  'finance',
  'legal',
  'risk',
  'strategy',
  'technology',
  'people',
  'fundraising',
  'sector',
] as const;

/** The board template in the reader's language, ready to add. */
export function templateSkills(locale: Locale = 'en'): { name: string; description: string }[] {
  return TEMPLATE.map((id) => ({
    name: translate(locale, `skills.template.${id}`),
    description: translate(locale, `skills.template.${id}About`),
  }));
}

type Matrix = {
  mine: string;
  people: readonly { userId: string; ratings: readonly { skillId: string; level: SkillLevel }[] }[];
};

/** The matrix with the reader's own rating of one skill set, or taken off with null. */
export function withMyRating<M extends Matrix>(
  matrix: M,
  skillId: string,
  level: SkillLevel | null,
): M {
  return {
    ...matrix,
    people: matrix.people.map((person) => {
      if (person.userId !== matrix.mine) return person;
      const others = person.ratings.filter((rating) => rating.skillId !== skillId);
      return { ...person, ratings: level === null ? others : [...others, { skillId, level }] };
    }),
  };
}
