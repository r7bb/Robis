'use client';

import { useState } from 'react';

export type Slide = 'next' | 'previous' | null;

/**
 * Which way the week just moved, so the grid can slide in from that side:
 * later weeks from the right, earlier ones from the left, and nothing on
 * the first showing or when only the zone changed (the server draws the
 * week in its own zone, and the page moves it to yours as it loads).
 * Kept the way React keeps a value from the last render.
 */
export function useWeekSlide(firstDay: string, zone: string): Slide {
  const [shown, setShown] = useState<{ firstDay: string; zone: string; slide: Slide }>({
    firstDay,
    zone,
    slide: null,
  });
  if (shown.firstDay !== firstDay || shown.zone !== zone) {
    const slide: Slide =
      shown.zone !== zone ? null : firstDay > shown.firstDay ? 'next' : 'previous';
    setShown({ firstDay, zone, slide });
    return slide;
  }
  return shown.slide;
}
