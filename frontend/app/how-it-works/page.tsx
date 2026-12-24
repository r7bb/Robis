'use client';

import { GeistSans } from 'geist/font/sans';
import { CutTheWire } from '../../features/how-it-works/cut-the-wire.tsx';
import {
  BuiltWith,
  Decisions,
  Gaps,
  Pieces,
  Roles,
} from '../../features/how-it-works/engineering.tsx';
import { KeyPath } from '../../features/how-it-works/key-path.tsx';
import { KeysDemo } from '../../features/how-it-works/keys-demo.tsx';
import { OnTheBoard, Opening } from '../../features/how-it-works/opening.tsx';
import { Everything } from '../../features/landing/everything.tsx';
import { Faq } from '../../features/landing/faq.tsx';
import { ENGINEERING_FAQ } from '../../features/landing/faq-copy.ts';
import { SiteFooter } from '../../features/landing/footer.tsx';
import {
  LazyCatchTheDuplicate,
  LazyMakeARule,
  LazyPlanAProject,
  WhenNear,
} from '../../features/landing/lazy.tsx';
import { PublicHeader } from '../../features/landing/public-header.tsx';
import { Closing } from '../../features/landing/sections.tsx';
import { useUnderHeader } from '../../features/landing/use-scroll.ts';

/**
 * How Robis works, shown rather than told.
 *
 * This page used to be the architecture as prose: numbered steps, a grid
 * of decisions, a list of services. All true, and all of it read like a
 * README. The claims it made (changes land locally first, two people's
 * edits merge, everything has a key) are things a visitor can do in a
 * browser tab, so now the page lets them:
 *
 * 1. Three lines for the three ideas, and a way to each part.
 * 2. Cut the wire: two real Yjs documents, a switch between them, and a
 *    merge the visitor causes. Then the same behaviour on the real board.
 * 3. One key followed from the keyboard to a teammate's screen, the stage
 *    held still while the steps scroll past it.
 * 4. A small board that answers the real board's keys.
 * 5. The smart parts to try (a rule, the duplicate finder, the planner)
 *    and everything Robis does, moved here from the landing to keep that
 *    page short.
 * 6. The engineering, kept because it is checkable: the pieces over one
 *    database, the 404 that is not a 403, the decisions, the stack, and
 *    the gaps still open.
 *
 * Set as a long read in the landing page's language: paper with contour
 * lines behind the opening, a contents list beside it, a line along the
 * top that fills as the page is read, one dark sheet, the tint family,
 * Geist, and the same dark band to finish.
 */

/** The real board, offline and back (`frontend/public/shots`, checked by the screenshot tests). */
const SHOTS = { offline: '/shots/offline.webp', back: '/shots/reconnected.webp' };

export default function HowItWorks() {
  // The header turns dark while a dark section is behind it, as on the landing.
  const [wireRef, underWire] = useUnderHeader<HTMLElement>();
  const [closingRef, underClosing] = useUnderHeader<HTMLElement>();

  return (
    <div data-paper="" className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <div aria-hidden="true" data-hiw-progress="" />
      <PublicHeader current="/how-it-works" dark={underWire || underClosing} />

      <main>
        <Opening />

        <div className="px-[clamp(0.5rem,1.5vw,1.25rem)]">
          <CutTheWire sectionRef={wireRef} />
        </div>

        <OnTheBoard offline={SHOTS.offline} back={SHOTS.back} />
        <KeyPath />
        <KeysDemo />
        {/* The smart parts, tried by the visitor: moved here from the landing to keep it short. */}
        <WhenNear
          id="make-a-rule"
          className="scroll-mt-20"
          fallback={
            <div
              aria-hidden="true"
              className="min-h-[116rem] md:min-h-[84rem] lg:min-h-[71rem] bg-surface"
            />
          }
        >
          <LazyMakeARule />
        </WhenNear>
        <WhenNear
          id="catch-the-duplicate"
          className="scroll-mt-20"
          fallback={
            <div
              aria-hidden="true"
              className="min-h-[88rem] md:min-h-[76rem] lg:min-h-[54rem] bg-surface"
            />
          }
        >
          <LazyCatchTheDuplicate />
        </WhenNear>
        <WhenNear
          id="plan-a-project"
          className="scroll-mt-20"
          fallback={
            <div
              aria-hidden="true"
              className="min-h-[96rem] md:min-h-[84rem] lg:min-h-[65rem] bg-surface"
            />
          }
        >
          <LazyPlanAProject />
        </WhenNear>
        <Everything />
        <Pieces />
        <Roles />
        <Decisions />
        <BuiltWith />
        <Faq
          questions={ENGINEERING_FAQ}
          id="engineering-questions"
          title="Engineering questions"
          aside="How it is built, including the answers that are no."
        />
        <Gaps />

        <div className="mt-[clamp(2rem,6vh,4rem)]">
          <Closing href="/start" label="Get started" sectionRef={closingRef} />
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
