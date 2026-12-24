'use client';

import { useEffect, useRef } from 'react';

/**
 * Calls `onAnchor` with the address's anchor once the page is up and again
 * each time it changes: how a link to `#everything-passkeys` or
 * `#question-…` (from the site palette, or pasted) reaches the section that
 * shows it. Always the latest `onAnchor`, so it may close over state.
 */
export function useAnchor(onAnchor: (hash: string) => void) {
  const latest = useRef(onAnchor);
  latest.current = onAnchor;
  useEffect(() => {
    const read = () => latest.current(window.location.hash);
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
}
