import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * One-time tips: never a line that sits on the page. A tip floats up for a
 * few seconds at the moment it applies (for the message menu, the first
 * time a pointer rests on a message), once a page load, until what it is
 * about is first used or it is put away with Got it, and after that never
 * again on this device. Kept in the browser only (a per-device nicety,
 * nothing personal); where storage is blocked a tip counts as seen, so it
 * never nags.
 */

const PREFIX = 'robis:tip:';
/** Stored once the tip has done its work: used, or put away with Got it. */
const SEEN = '1';
/** Said to whoever is showing a tip when it has been seen elsewhere on the page. */
export const TIP_SEEN_EVENT = 'robis:tip-seen';

export type TipName = 'message-menu';

/** Where a tip is: still to be used, or done with. */
export type TipStage = 'fresh' | 'seen';

/**
 * What a stored value says of a tip's stage. Only use or Got it counts as
 * done: anything else, an earlier showing included, is still fresh.
 */
export function stageOf(stored: string | null): TipStage {
  return stored === SEEN ? 'seen' : 'fresh';
}

/** Whether a tip shows: at its cue, until it is done with. */
export function tipShows(stage: TipStage, cued: boolean): boolean {
  return stage === 'fresh' && cued;
}

export function tipStage(name: TipName): TipStage {
  try {
    return stageOf(window.localStorage.getItem(PREFIX + name));
  } catch {
    return 'seen';
  }
}

export function markTipSeen(name: TipName): void {
  try {
    window.localStorage.setItem(PREFIX + name, SEEN);
  } catch {
    // Nowhere to keep it: the tip may show again, which is harmless.
  }
  window.dispatchEvent(new CustomEvent(TIP_SEEN_EVENT, { detail: name }));
}

/** How a message's menu is opened, said for the pointer in hand. */
export function messageMenuTip(touch: boolean, locale: Locale = 'en'): string {
  return translate(locale, touch ? 'chat.tip.touch' : 'chat.tip.pointer');
}

/**
 * The keys that open a message's menu, for `aria-keyshortcuts` on the list
 * of messages, so a keyboard or screen reader user hears them whether or
 * not the tip is on screen.
 */
export const MESSAGE_MENU_KEYS = 'Shift+F10 ContextMenu';
