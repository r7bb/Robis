import { DEMO_DESCRIPTION_MAX } from '@robis/shared';
import { boardHref, planHref } from '../../lib/links.ts';

/**
 * A description drafted in "Plan a project" on the landing, carried into a
 * new sandbox so its planner opens with it. It travels after the `#` of
 * the try page's address, which a browser never sends to a server, so the
 * text is not in any request log on the way; the planner page then takes
 * it as `?about=`, as it does from Sapha's "plan a … app".
 */

const KEY = 'plan';

/** Line breaks and tabs as spaces; other control, format and separator characters dropped. */
function plainLine(text: string): string {
  return text
    .replace(/[\n\r\t]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** At most the landing's limit, cut between whole characters so an emoji is never split in two. */
const capped = (text: string) => Array.from(text).slice(0, DEMO_DESCRIPTION_MAX).join('').trim();

/** The try page, carrying a description for the sandbox's planner when there is one. */
export function tryWithPlanHref(description: string): string {
  const about = capped(plainLine(description));
  return about ? `/try#${KEY}=${encodeURIComponent(about)}` : '/try';
}

/** The description an address's `#plan=` carries, cleaned and capped, or '' for none. */
export function carriedPlan(hash: string): string {
  for (const pair of hash.replace(/^#/, '').split('&')) {
    const at = pair.indexOf('=');
    if (at === -1 || pair.slice(0, at) !== KEY) continue;
    try {
      const text = decodeURIComponent(pair.slice(at + 1).replace(/\+/g, ' '));
      return capped(plainLine(text));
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
