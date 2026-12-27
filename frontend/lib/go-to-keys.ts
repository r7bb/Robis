/**
 * Going places by keyboard: G, then a letter, opens a workspace page, as
 * the sidebar's links do. The second key must come soon after the first,
 * so a lone G typed by mistake does nothing for long. No React here.
 */

import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';

/** The path that stands for your own profile, filled in with who you are. */
const YOUR_PROFILE = 'people/@me';

export type GoTo = {
  /** The second key, lower case. */
  key: string;
  /** The page, as the sidebar names it. */
  name: string;
  /** Under the workspace: '' for its home. */
  path: string;
};

export const GO_TO: readonly GoTo[] = [
  { key: 'h', name: 'Home', path: '' },
  { key: 'f', name: 'Feed', path: 'feed' },
  { key: 's', name: 'Spaces', path: 'spaces' },
  { key: 'm', name: 'Meetings', path: 'meetings' },
  { key: 'c', name: 'Calendar', path: 'meetings/calendar' },
  { key: 'a', name: 'Activity', path: 'insights/activity' },
  { key: 'v', name: 'Saved', path: 'saved' },
  { key: 'i', name: 'Insights', path: 'insights' },
  { key: 'r', name: 'Releases', path: 'releases' },
  { key: 'o', name: 'Automations', path: 'automations' },
  { key: 'p', name: 'People', path: 'people' },
  // Where direct messages are off, the page says so and nothing else.
  { key: 'd', name: 'Direct messages', path: 'direct' },
  { key: 'y', name: 'Your profile', path: YOUR_PROFILE },
];

/** Each page as the sidebar names it; Home and your profile, which it does not list, by their own. */
const PAGE_NAMES: Readonly<Record<string, MessageKey>> = {
  '': 'keys.home',
  feed: 'nav.feed',
  spaces: 'nav.spaces',
  meetings: 'nav.meetings',
  'meetings/calendar': 'nav.calendar',
  'insights/activity': 'nav.activity',
  saved: 'nav.saved',
  insights: 'nav.insights',
  releases: 'nav.releases',
  automations: 'nav.automations',
  people: 'nav.people',
  direct: 'nav.direct',
  [YOUR_PROFILE]: 'keys.profile',
};

/** A page's name in the reader's language, or as the table has it for one not listed here. */
export function goToName(target: GoTo, locale: Locale = 'en'): string {
  const key = PAGE_NAMES[target.path];
  return key ? translate(locale, key) : target.name;
}

/** How long after G the second key still counts. */
export const GO_TO_WINDOW_MS = 1_500;

/** Where a page lives in a workspace; your profile by `me`, or People while you are not yet known. */
export function goToHref(workspaceId: string, target: GoTo, me: string | null = null): string {
  const base = `/workspaces/${workspaceId}`;
  if (target.path === YOUR_PROFILE) return me ? `${base}/people/${me}` : `${base}/people`;
  return target.path ? `${base}/${target.path}` : base;
}

/** The sidebar's `aria-keyshortcuts` for a page, if it has one: "g f". */
export function keyshortcutFor(path: string): string | undefined {
  const target = GO_TO.find((g) => g.path === path);
  return target ? `g ${target.key}` : undefined;
}

type KeyLike = {
  /** Missing on some synthetic events (a browser's autofill). */
  key: string | undefined;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
};

const MODIFIERS = new Set(['shift', 'control', 'alt', 'meta', 'capslock']);

/** When G was pressed and still counts, or null. */
export type GoToState = { since: number } | null;

/**
 * What a key press means, given the state before it: arm on G, go on a
 * known second key in time, and disarm on anything else (a key it does not
 * know, Escape, or too late); a lone modifier leaves it be. `used` says
 * the key was the shortcut's, so nothing else on the page should act on it.
 */
export function readGoToKey(
  state: GoToState,
  event: KeyLike,
  now: number,
): { state: GoToState; used: boolean; target?: GoTo } {
  if (event.ctrlKey || event.metaKey || event.altKey) return { state: null, used: false };
  const key = (event.key ?? '').toLowerCase();
  // A modifier pressed on its own (Shift on the way to a letter) changes nothing.
  if (MODIFIERS.has(key)) return { state, used: false };
  const armed = state !== null && now - state.since <= GO_TO_WINDOW_MS;
  if (armed) {
    const target = GO_TO.find((g) => g.key === key);
    if (target) return { state: null, used: true, target };
    // G again starts over; anything else (Escape too, which may be closing
    // a menu) goes through to the page, disarmed.
    if (key === 'g') return { state: { since: now }, used: true };
    return { state: null, used: false };
  }
  if (key === 'g' && !event.repeat) return { state: { since: now }, used: true };
  return { state: null, used: false };
}
