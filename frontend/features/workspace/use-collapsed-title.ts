'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

/** The phone's width, where the top bar takes up a screen's title. */
const PHONE = '(max-width: 767px)';

/**
 * A screen's big title, once it has scrolled up out of sight, for the
 * phone's top bar to show in its place, as apps' bars take up a large
 * title (the title itself shrinks as it goes, in globals.css). Null while
 * the title is in view, on a screen without one, and above the phone's width.
 * The title is looked for again as the screen fills in, since most arrive
 * after their data.
 */
export function useCollapsedTitle(): string | null {
  const pathname = usePathname();
  const [title, setTitle] = useState<string | null>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: starts afresh on each new screen
  useEffect(() => {
    setTitle(null);
    const main = document.getElementById('main');
    if (!main || !window.matchMedia(PHONE).matches) return;
    let watched: Element | null = null;
    // The page runs under the frosted bar (workspace-frame.tsx): a title is
    // out of sight once it has gone under the bar, not above the screen.
    const underBar = Number.parseFloat(getComputedStyle(main).paddingTop) || 0;
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        // Gone above the screen's top, not below it: a title further down is not taken up.
        const above = entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0) + 1;
        setTitle(!entry.isIntersecting && above ? entry.target.textContent?.trim() || null : null);
      },
      { root: main, rootMargin: `-${underBar}px 0px 0px 0px` },
    );
    const find = () => {
      const heading = main.querySelector('h1:not(.sr-only)');
      if (heading === watched) return;
      if (watched) seen.unobserve(watched);
      watched = heading;
      if (heading) seen.observe(heading);
      else setTitle(null);
    };
    find();
    const filling = new MutationObserver(find);
    filling.observe(main, { childList: true, subtree: true });
    return () => {
      seen.disconnect();
      filling.disconnect();
    };
  }, [pathname]);

  return title;
}
