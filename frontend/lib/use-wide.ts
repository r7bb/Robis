'use client';

import { useEffect, useState } from 'react';

/** Tailwind's `lg`: from here the Chat page lists its rooms down the left. */
const WIDE_QUERY = '(min-width: 1024px)';

/**
 * Whether the screen is at least Tailwind's `lg` wide, following it as the
 * window is resized. Null on the server and until the page has been read:
 * then both of a pair of layouts are drawn and CSS shows the right one, so
 * the first paint never jumps; once known, the one not shown can be left out.
 */
export function useWide(): boolean | null {
  const [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => {
    const query = window.matchMedia(WIDE_QUERY);
    const follow = () => setWide(query.matches);
    follow();
    query.addEventListener('change', follow);
    return () => query.removeEventListener('change', follow);
  }, []);
  return wide;
}
