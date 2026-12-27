'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { Answers } from './answers.tsx';
import { Faq } from './faq.tsx';
import { FAQ } from './faq-copy.ts';
import { Features } from './features.tsx';
import { Hero } from './hero.tsx';
import { useMotionPaused } from './landing-motion.ts';
import { Pulled } from './pulled.tsx';
import { Closing } from './sections.tsx';
import { useSiteFrame } from './site-frame.tsx';
import { ThreeSteps } from './three-steps.tsx';
import { useOnScreen, useUnderHeader } from './use-scroll.ts';
import { waysIn } from './ways-in.ts';

/**
 * The landing page, one story in one scroll:
 *
 * 1. Paper: what Robis is in one line, the ways in, and a board of small
 *    issue cards moving across their lanes, all in the first view.
 * 2. The page goes dark and the questions a team asks all day pile up.
 * 3. A lime circle opens into the answer, with the real app behind tabs.
 * 4. What it does, card by card, each with a piece of the real app.
 * 5. How to start, in three steps.
 * 6. A few plain questions, then a dark band with the ways in and a short
 *    line of figures from the repository: built in the open.
 *
 * Kept short on purpose, for someone who has never used a tool like this.
 * Everything else (the hands-on demos, the full list of what Robis does,
 * cutting the wire, the engineering questions) lives on How it works,
 * where a reader who wants it goes looking.
 *
 * Every screenshot is the real app. There is no customer logo wall,
 * because Robis has no customers and inventing some would be the one
 * dishonest thing on a page like this.
 */
export function LandingPage() {
  // Whether you are signed in, as a plain yes or no: a visitor's console
  // meets no 401, and the page renders either way.
  const { data } = useQuery({
    queryKey: ['session'],
    queryFn: () => call(contracts['auth.session']),
    retry: false,
  });

  // The header turns dark while a dark section is behind it.
  const [pulledRef, underPulled] = useUnderHeader<HTMLDivElement>();
  const [closingRef, underClosing] = useUnderHeader<HTMLElement>();
  // One way in on screen at a time: the header's button steps aside while
  // the hero's or the closing band's own buttons are in view.
  const [heroCtaRef, heroCtaShown] = useOnScreen<HTMLDivElement>();
  const [closingCtaRef, closingCtaShown] = useOnScreen<HTMLDivElement>();

  // Pause motion in the header holds what moves by itself (`landing-motion.ts`).
  const motionPaused = useMotionPaused();

  // Trying needs no account, so it leads; signed in, the way back in.
  const ways = waysIn(data?.signedIn === true);

  // The site's shared header (`site-frame.tsx`) is told what this page
  // knows, and the frame carries the page's mark for motion paused, which
  // the styles read.
  useSiteFrame(
    {
      cta: ways.main,
      ctaHidden: heroCtaShown || closingCtaShown,
      dark: underPulled || underClosing,
    },
    { 'data-motion-paused': motionPaused ? '' : undefined },
  );

  return (
    <main>
      <Hero ways={ways} ctaRef={heroCtaRef} />
      <Pulled stageRef={pulledRef} />
      <Answers />
      <Features />
      <ThreeSteps />
      <Faq
        questions={FAQ}
        id="questions"
        title="Questions"
        aside="Short answers, including the ones that are no."
      />
      <Closing ways={ways} sectionRef={closingRef} ctaRef={closingCtaRef} builtInTheOpen />
    </main>
  );
}
