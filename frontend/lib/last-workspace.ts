/**
 * The workspace last open on this device, so the installed app's shortcuts
 * (hold its icon on the home screen) open Inbox, Chat, Feed or Search there.
 * Only an id; one you have since left shows its own "not a member" page.
 */
import { APP_TABS, type AppTab, tabHref } from './app-tabs.ts';

const KEY = 'robis.last-workspace';
/** Workspace ids are UUIDs; anything else kept here is not followed. */
const WORKSPACE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The shortcuts the manifest offers; Boards is the app's own start. */
export const SHORTCUT_PLACES: readonly AppTab[] = APP_TABS.filter((tab) => tab !== 'boards');

export function rememberWorkspace(workspaceId: string): void {
  if (!WORKSPACE_ID.test(workspaceId)) return;
  try {
    localStorage.setItem(KEY, workspaceId);
  } catch {
    // Private mode: the shortcuts open the list of workspaces instead.
  }
}

export function lastWorkspace(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/**
 * Where a shortcut goes: the place in the last workspace, or the list of
 * workspaces when there is none, the id is not one, or the place is unknown.
 */
export function shortcutHref(place: string, workspaceId: string | null): string {
  const known = SHORTCUT_PLACES.find((tab) => tab === place);
  if (!known || !workspaceId || !WORKSPACE_ID.test(workspaceId)) return '/workspaces';
  return tabHref(known, workspaceId);
}
