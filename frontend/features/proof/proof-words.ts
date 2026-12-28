import {
  type ContributionCategory,
  durationText,
  type ProofCategory,
  type ProofSummary,
} from '@robis/shared';
import { en } from '../../lib/i18n/messages/en.ts';
import { CATEGORY_TITLE } from '../contribution/contribution-model.ts';

/**
 * A proof of work page in words, in English: it is read by people outside
 * Robis (an employer, a tutor), so it says the same to everyone, as the
 * public release notes do.
 */

/** "30 November 2026": with the year, as a CV is read years later. */
export function proofDay(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

export function categoryName(category: ContributionCategory): string {
  return en[CATEGORY_TITLE[category]];
}

/** A category's figure: the count, or the time for time logged. */
export function proofFigure(entry: ProofCategory): string {
  return entry.minutes !== null ? durationText(entry.minutes) : String(entry.count);
}

/** The badge's word and the sentence behind it. */
export function sourceWords(entry: ProofCategory): { badge: string; means: string } {
  return entry.source === 'audit_trail'
    ? { badge: 'Verifiable', means: 'Counted from the workspace’s audit trail.' }
    : { badge: 'Editable', means: 'Counted from things members can edit.' };
}

/** The page's title: whose work and where. */
export function proofTitle(summary: ProofSummary): string {
  return `${summary.person.name}’s work in ${summary.workspace.name}`;
}

/** Said wherever a name is shown: the person typed it, Robis did not check it. */
export const NAMES_NOTE = 'Names are chosen by the person and are not checked by Robis.';

/** "a workspace of 5 people": so a workspace of one is plain to see. */
export function workspaceSize(members: number): string {
  return `a workspace of ${members} ${members === 1 ? 'person' : 'people'}`;
}

/** One line for link previews: the period, the workspace's size, the first three counts above none, and the names note. */
export function proofDescription(summary: ProofSummary): string {
  const shown = summary.categories
    .filter((entry) => entry.count > 0)
    .slice(0, 3)
    .map((entry) => `${categoryName(entry.category)}: ${proofFigure(entry)}`);
  const period = `${proofDay(summary.period.from)} to ${proofDay(summary.period.to)}`;
  const counts = shown.length > 0 ? ` ${shown.join(', ')}.` : '';
  return `A signed summary from Robis, ${period}, in ${workspaceSize(summary.workspace.members)}.${counts} ${NAMES_NOTE}`;
}
