'use client';

import { useEffect, useState } from 'react';

/**
 * Whether the screen is mostly touched (a phone, a tablet): it opens its
 * own camera from a file input, and moves board cards by a held press
 * rather than the browser's own drag. False on the server and until the
 * page has been read, so the first paint matches the server's.
 */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => setCoarse(window.matchMedia('(pointer: coarse)').matches), []);
  return coarse;
}
