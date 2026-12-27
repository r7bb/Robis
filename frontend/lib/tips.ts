import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * One-time tips: shown in full on the first visit, then only as a brief
 * reminder at the first moment it applies (for the message menu, the first
 * time a pointer rests on a message), until used or put away, and after
 * that never again on this device. Kept in the browser only (a per-device
 * nicety, nothing personal); where storage is blocked a tip counts as
 * seen, so it never nags.
 */

const PREFIX = 'robis:tip:';
/** Stored once the tip has had its one full showing. */
const SHOWN = 'shown';
/** Stored once the tip has done its work: used, or put away with Got it. */
const SEEN = '1';
/** Said to whoever is showing a tip when it has been seen elsewhere on the page. */
export const TIP_SEEN_EVENT = 'robis:tip-seen';

export type TipName = 'message-menu';

/** Where a tip is: never shown, shown once in full, or done with. */
export type TipStage = 'fresh' | 'shown' | 'seen';

/** What a stored value says of a tip's stage; anything unknown counts as never shown. */
export function stageOf(stored: string | null): TipStage {
  if (stored === SEEN) return 'seen';
  if (stored === SHOWN) return 'shown';
  return 'fresh';
}

/**
 * Whether a tip shows: in full while fresh, as a reminder once shown and
 * only on the first hover of what it is about, never once seen.
 */
export function tipShows(stage: TipStage, hovered: boolean): 'full' | 'reminder' | null {
  if (stage === 'fresh') return 'full';
  if (stage === 'shown' && hovered) return 'reminder';
  return null;
}

export function tipStage(name: TipName): TipStage {
  try {
    return stageOf(window.localStorage.getItem(PREFIX + name));
  } catch {
    return 'seen';
  }
}

/** The tip has had its full showing: from now on only the reminder. */
export function markTipShown(name: TipName): void {
  try {
    if (stageOf(window.localStorage.getItem(PREFIX + name)) === 'fresh') {
      window.localStorage.setItem(PREFIX + name, SHOWN);
    }
  } catch {
    // Nowhere to keep it: it counts as seen anyway.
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
