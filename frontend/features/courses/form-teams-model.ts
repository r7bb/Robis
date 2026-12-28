import { hourRuns, teamSummary } from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Proposal } from './courses-model.ts';

/**
 * Forming teams on screen, with no React: the teams as the instructor
 * arranges them, moves between them, what each covers, and the words for
 * a roster's problems.
 */

type Person = Proposal['people'][number];

/** Move one person to another team. A team left empty stays, so names keep their places. */
export function movePerson(teams: readonly string[][], personId: string, to: number): string[][] {
  return teams.map((team, index) => {
    const without = team.filter((id) => id !== personId);
    return index === to ? [...without, personId] : without;
  });
}

/** The teams to make: each with its name, empty ones left out. */
export function teamsToMake(teams: readonly string[][], names: readonly string[]) {
  return teams.flatMap((people, index) =>
    people.length > 0 ? [{ name: names[index]?.trim() ?? '', people: [...people] }] : [],
  );
}

/** Default names: the course's, then Team and a number. */
export function defaultNames(course: string, count: number): string[] {
  return Array.from({ length: count }, (_, index) => `${course} Team ${index + 1}`);
}

/** What a team covers, with hours as runs within a day. */
export function coverage(team: readonly string[], people: readonly Person[]) {
  const members = people.filter((person) => team.includes(person.id));
  const summary = teamSummary(members);
  return { ...summary, runs: hourRuns(summary.shared), size: members.length };
}

/** Whether a team, as arranged, is outside the sizes asked for. */
export const outsideSizes = (size: number, sizes: { min: number; max: number }) =>
  size < sizes.min || size > sizes.max;

export const DAY_WORDS: readonly MessageKey[] = [
  'formTeams.day.0',
  'formTeams.day.1',
  'formTeams.day.2',
  'formTeams.day.3',
  'formTeams.day.4',
  'formTeams.day.5',
  'formTeams.day.6',
];
