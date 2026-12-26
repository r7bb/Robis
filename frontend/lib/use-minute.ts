'use client';

import { useEffect, useState } from 'react';

/** How often "now" moves on. */
const TICK_MS = 60_000;

/**
 * The browser's clock, moving on each minute; null while rendering on the
 * server and for the first paint, so the page hydrates with what the server
 * sent rather than with a time the server could not know. Off, it keeps no
 * timer and stays null, so nothing ticks for a page with nothing to time.
 */
export function useMinute(on = true): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (!on) {
      setNow(null);
      return;
    }
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, [on]);
  return now;
}
