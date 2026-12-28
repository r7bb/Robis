'use client';

import { Hero, Limits, Proof, Sight, Term } from '../../features/for-courses/for-courses.tsx';
import { Closing } from '../../features/landing/sections.tsx';
import { useSiteFrame } from '../../features/landing/site-frame.tsx';
import { useOnScreen, useUnderHeader } from '../../features/landing/use-scroll.ts';
import { waysIn } from '../../features/landing/ways-in.ts';

/**
 * Robis for course teams: what an instructor gets over a term, what they
 * see and never see, what students keep, and the limits, said plainly.
 * Linked from the site's header (`public-header.tsx`).
 *
 * The header turns dark over the closing band, as on the other pages, and
 * puts its own button away while the hero's buttons are on screen.
 */
export default function ForCourses() {
  const [closingRef, underClosing] = useUnderHeader<HTMLElement>();
  const [ctaRef, heroButtons] = useOnScreen<HTMLDivElement>();
  useSiteFrame({ dark: underClosing, ctaHidden: heroButtons });

  return (
    <main>
      <Hero ctaRef={ctaRef} />
      <Term />
      <Sight />
      <Proof />
      <Limits />
      <Closing ways={waysIn(false)} sectionRef={closingRef} />
    </main>
  );
}
