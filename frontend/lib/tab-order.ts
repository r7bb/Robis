/**
 * The order of the phone's five tabs, chosen on the account page and kept
 * on this device, as Linear lets its mobile app's bar be rearranged. The
 * same order is the order a finger swipes the screens in.
 */
import { useSyncExternalStore } from 'react';
import { APP_TABS, type AppTab } from './app-tabs.ts';

const KEY = 'robis.tab-order';
/** Said on the window when the order changes in this tab; other tabs hear `storage`. */
const CHANGED = 'robis:tab-order';

/** A kept order, if it names every tab once; otherwise the usual order. */
export function tabOrderFrom(kept: unknown): readonly AppTab[] {
  if (!Array.isArray(kept) || kept.length !== APP_TABS.length) return APP_TABS;
  const seen = new Set(kept);
  return APP_TABS.every((tab) => seen.has(tab)) ? (kept as AppTab[]) : APP_TABS;
}

/** The order with `tab` moved one place that way; unchanged at either end. */
export function moveTab(
  order: readonly AppTab[],
  tab: AppTab,
  way: 'earlier' | 'later',
): readonly AppTab[] {
  const from = order.indexOf(tab);
  const to = from + (way === 'earlier' ? -1 : 1);
  if (from < 0 || to < 0 || to >= order.length) return order;
  const next = [...order];
  next[from] = order[to] as AppTab;
  next[to] = tab;
  return next;
}

/** Whether an order is the usual one. */
export function isUsualOrder(order: readonly AppTab[]): boolean {
  return order.every((tab, at) => tab === APP_TABS[at]);
}

function keptText(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function parse(text: string | null): readonly AppTab[] {
  if (!text) return APP_TABS;
  try {
    return tabOrderFrom(JSON.parse(text));
  } catch {
    return APP_TABS;
  }
}

// One array per kept text, so React sees the same order until it changes.
let cached: { text: string | null; order: readonly AppTab[] } = { text: null, order: APP_TABS };

/** The order now, read as a swipe begins. */
export function currentTabOrder(): readonly AppTab[] {
  const text = keptText();
  if (text !== cached.text) cached = { text, order: parse(text) };
  return cached.order;
}

export function saveTabOrder(order: readonly AppTab[]): void {
  try {
    if (isUsualOrder(order)) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(order));
  } catch {
    // Private mode: the order holds only until the page closes.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

/** The tabs in the order chosen on this device. */
export function useTabOrder(): readonly AppTab[] {
  return useSyncExternalStore(subscribe, currentTabOrder, () => APP_TABS);
}
