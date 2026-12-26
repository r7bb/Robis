import type { Locale } from './i18n/locales.ts';
import { translate } from './i18n/translate.ts';

/**
 * One-time tips: shown until used or put away, then never again on this
 * device. Kept in the browser only (a per-device nicety, nothing personal);
 * where storage is blocked a tip counts as seen, so it never nags.
 */

const PREFIX = 'robis:tip:';
/** Said to whoever is showing a tip when it has been seen elsewhere on the page. */
export const TIP_SEEN_EVENT = 'robis:tip-seen';

export type TipName = 'message-menu';

export function tipSeen(name: TipName): boolean {
  try {
    return window.localStorage.getItem(PREFIX + name) === '1';
  } catch {
    return true;
  }
}

export function markTipSeen(name: TipName): void {
  try {
    window.localStorage.setItem(PREFIX + name, '1');
  } catch {
    // Nowhere to keep it: the tip may show again, which is harmless.
  }
  window.dispatchEvent(new CustomEvent(TIP_SEEN_EVENT, { detail: name }));
}

/** How a message's menu is opened, said for the pointer in hand. */
export function messageMenuTip(touch: boolean, locale: Locale = 'en'): string {
  return translate(locale, touch ? 'chat.tip.touch' : 'chat.tip.pointer');
}
