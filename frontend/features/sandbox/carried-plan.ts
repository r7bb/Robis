import { DEMO_DESCRIPTION_MAX } from '@robis/shared';
import { boardHref, planHref } from '../../lib/links.ts';
import { carriedLine } from './carry-text.ts';

/**
 * A description drafted in "Plan a project" on the landing, carried into a
 * new sandbox so its planner opens with it. It travels after the `#` of
 * the try page's address, which a browser never sends to a server, so the
 * text is not in any request log on the way; the planner page then takes
 * it as `?about=`, as it does from Sapha's "plan a … app".
 */

const KEY = 'plan';

/** The try page, carrying a description for the sandbox's planner when there is one. */
export function tryWithPlanHref(description: string): string {
  const about = carriedLine(description, DEMO_DESCRIPTION_MAX);
  return about ? `/try#${KEY}=${encodeURIComponent(about)}` : '/try';
}

/** The description an address's `#plan=` carries, cleaned and capped, or '' for none. */
export function carriedPlan(hash: string): string {
  for (const pair of hash.replace(/^#/, '').split('&')) {
    const at = pair.indexOf('=');
    if (at === -1 || pair.slice(0, at) !== KEY) continue;
    try {
      const text = decodeURIComponent(pair.slice(at + 1).replace(/\+/g, ' '));
      return carriedLine(text, DEMO_DESCRIPTION_MAX);
    } catch {
      return '';
    }
  }
  return '';
}

/** Where a new sandbox opens: its planner with the carried description, or its board. */
export function afterSandboxHref(workspaceId: string, projectId: string, carried: string): string {
  return carried ? planHref(workspaceId, projectId, carried) : boardHref(workspaceId, projectId);
}
