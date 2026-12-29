/**
 * Whether the Direct page shows conversations. Direct messages are off in a
 * workspace until an owner turns them on, and the server then answers every
 * direct request with a 404; the sidebar and palette already hide the way
 * in, so only an old link or bookmark lands here.
 */

import { settingsSectionHref } from '../../lib/settings-pages.ts';

export type DirectPage = 'waiting' | 'off' | 'on';

/**
 * From the workspace's switch, undefined until the workspace has loaded. If
 * it could not be read at all, the list is shown, as it says what went wrong.
 */
export function directPage(enabled: boolean | undefined, failed = false): DirectPage {
  if (enabled === undefined) return failed ? 'on' : 'waiting';
  return enabled ? 'on' : 'off';
}

/** The switch itself, in the workspace’s settings (Features). */
export function directSwitchHref(workspaceId: string): string {
  return settingsSectionHref(workspaceId, 'direct', 'direct-policy');
}
