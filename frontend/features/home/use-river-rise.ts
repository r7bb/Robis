'use client';

import { useSyncExternalStore } from 'react';

/** Set once the river has risen in this browser tab's session. */
const ROSE_KEY = 'robis:home-river-rose';

/** Whether this page load is the session's first look at the river; read once per load. */
let firstLook: boolean | null = null;

const noSubscription = () => () => {};

function readFirstLook(): boolean {
  if (firstLook !== null) return firstLook;
  try {
    firstLook = window.sessionStorage.getItem(ROSE_KEY) === null;
    window.sessionStorage.setItem(ROSE_KEY, '1');
  } catch {
    // Storage refused (a private window, a full quota): stay still rather than rise every visit.
    firstLook = false;
  }
  return firstLook;
}

/**
 * Whether the river's bands rise in: only on the first home of a session,
 * so coming back to the home finds it already in place. Never during the
 * server render. `settle` is called once the rise is over, so a later
 * visit in the same tab, without a reload, stays still too.
 */
export function useRiverRise(): { rises: boolean; settle: () => void } {
  const rises = useSyncExternalStore(noSubscription, readFirstLook, () => false);
  return {
    rises,
    settle: () => {
      firstLook = false;
    },
  };
}
