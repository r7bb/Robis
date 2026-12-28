'use client';

import { useSyncExternalStore } from 'react';
import { DEFAULT_PREFS, type DisplayPrefs, PREFS_KEY, readPrefs } from './display-prefs.ts';

/** Said on this page when the settings change here; `storage` says it for other tabs. */
const CHANGED = 'robis:display-changed';

let cache: { raw: string | null; prefs: DisplayPrefs } = { raw: null, prefs: DEFAULT_PREFS };
/** Where the settings live when this browser will not store them: for this page only. */
let unsaved: string | null = null;

function stored(): string | null {
  if (unsaved !== null) return unsaved;
  try {
    return window.localStorage.getItem(PREFS_KEY);
  } catch {
    return null;
  }
}

function snapshot(): DisplayPrefs {
  const raw = stored();
  if (raw !== cache.raw) cache = { raw, prefs: readPrefs(raw) };
  return cache.prefs;
}

function subscribe(changed: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === PREFS_KEY || event.key === null) changed();
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(CHANGED, changed);
  return () => {
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(CHANGED, changed);
  };
}

/** How this person likes the app to look on this device: the defaults until hydrated. */
export function useDisplayPrefs(): DisplayPrefs {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_PREFS);
}

/** Change some of them, here and in every other tab of this browser. */
export function setDisplayPrefs(change: Partial<DisplayPrefs>) {
  const next = { ...snapshot(), ...change };
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Storage turned off: the change holds for this page only.
    unsaved = JSON.stringify(next);
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** Whether a media query matches, kept up to date; false until hydrated. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export const SYSTEM_DARK = '(prefers-color-scheme: dark)';
export const SYSTEM_MORE_CONTRAST = '(prefers-contrast: more)';
