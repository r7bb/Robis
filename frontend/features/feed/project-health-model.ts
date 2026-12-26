import type { contracts, ProjectHealthState, ResponseOf } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate, translatePlural } from '../../lib/i18n/translate.ts';

/**
 * Project health as the Feed words it (Phase 2c): pure, so what each card
 * says is tested without a browser. Every state is said in words beside
 * the numbers that led to it, never by colour alone.
 */

export type ProjectHealth = ResponseOf<(typeof contracts)['feed.projects']>['projects'][number];

export const projectsKey = (workspaceId: string) => ['feed-projects', workspaceId] as const;

/** A board's state in words, in the chosen language. */
export const stateLabel = (state: ProjectHealthState, locale: Locale = 'en') =>
  translate(locale, `health.state.${state}`);

const DAY_MS = 86_400_000;

/** Done out of what is not cancelled, as a whole percentage. */
export function progressOf(project: Pick<ProjectHealth, 'open' | 'done'>): number {
  const total = project.open + project.done;
  return total === 0 ? 0 : Math.round((project.done / total) * 100);
}

/** The facts behind the state, most pressing first, at most three. */
export function factsOf(project: ProjectHealth, now = Date.now(), locale: Locale = 'en'): string[] {
  const say = (
    key: 'health.overdue' | 'health.urgent' | 'health.doneWeek' | 'health.open',
    count: number,
  ) => translatePlural(locale, key, count);
  const facts: string[] = [];
  if (project.overdue > 0) facts.push(say('health.overdue', project.overdue));
  if (project.urgent > 0) facts.push(say('health.urgent', project.urgent));
  if (project.state === 'quiet') {
    const days = Math.floor((now - new Date(project.lastMovedAt).getTime()) / DAY_MS);
    facts.push(translatePlural(locale, 'health.quiet', days));
  }
  if (project.doneRecently > 0) facts.push(say('health.doneWeek', project.doneRecently));
  if (project.state !== 'finished') facts.push(say('health.open', project.open));
  if (project.state === 'finished')
    facts.push(translatePlural(locale, 'health.allDone', project.done));
  return facts.slice(0, 3);
}
