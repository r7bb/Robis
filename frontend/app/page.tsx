'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { GeistSans } from 'geist/font/sans';
import type { CSSProperties } from 'react';
import { Answers } from '../features/landing/answers.tsx';
import { Faq } from '../features/landing/faq.tsx';
import { FAQ } from '../features/landing/faq-copy.ts';
import { Features } from '../features/landing/features.tsx';
import { SiteFooter } from '../features/landing/footer.tsx';
import { Hero } from '../features/landing/hero.tsx';
import { useMotionPaused } from '../features/landing/landing-motion.ts';
import { PublicHeader } from '../features/landing/public-header.tsx';
import { Pulled } from '../features/landing/pulled.tsx';
import { Closing } from '../features/landing/sections.tsx';
import { ThreeSteps } from '../features/landing/three-steps.tsx';
import { useOnScreen, useUnderHeader } from '../features/landing/use-scroll.ts';
import { call } from '../lib/api.ts';

/**
 * The landing page, one story in one scroll:
 *
 * 1. Night: the name alone, its mark in loose tiles, over dots with light
 *    falling down them. On scroll the tiles gather, the name docks into the
 *    header as its logo, the page turns to day and the promise comes up.
 * 2. The page goes dark and the questions a team asks all day pile up.
 * 3. A lime circle opens into the answer, with the real app behind tabs.
 * 4. What it does, card by card, each with a piece of the real app.
 * 5. How to start, in three steps.
 * 6. A few plain questions, then a dark band with the way in.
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
export default function Home() {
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
  // the hero's or the closing band's own buttons are in view. Not during the
  // opening, though, when the hero's buttons are on the stage but not shown.
  const [openingRef, inOpening] = useUnderHeader<HTMLSpanElement>();
  const [heroCtaRef, heroCtaShown] = useOnScreen<HTMLDivElement>();
  const [closingCtaRef, closingCtaShown] = useOnScreen<HTMLDivElement>();
  const ctaHidden = (heroCtaShown && !inOpening) || closingCtaShown;
  // The page opens dark, so the header is dark over it until day comes.
  const [duskRef, underDusk] = useUnderHeader<HTMLSpanElement>();
  // One name on screen: the header's logo stays away while the giant one
  // shows (on a wide screen the scroll hands one to the other instead).
  const [nameRef, nameShown] = useOnScreen<HTMLSpanElement>();

  // Pause motion in the header holds what moves by itself (`landing-motion.ts`).
  const motionPaused = useMotionPaused();

  const signedIn = data?.signedIn === true;
  // A visitor gets the short intro first; it ends on the sign-up form.
  const href = signedIn ? '/workspaces' : '/start';
  const label = signedIn ? 'Open your workspaces' : 'Get started';

  return (
    // Geist on the public pages only. The signed-in app keeps the system
    // font it was designed in.
    <div
      data-paper=""
      data-landing=""
      data-name-showing={nameShown ? '' : undefined}
      // The opening's endless drifts rest once it is scrolled past.
      data-opening-gone={!inOpening && !nameShown ? '' : undefined}
      data-motion-paused={motionPaused ? '' : undefined}
      // The header's logo takes its cue from the opening's timeline.
      style={{ timelineScope: '--opening, --pulled' } as CSSProperties}
      className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}
    >
      <PublicHeader
        cta={{ href, label }}
        ctaHidden={ctaHidden}
        current="/"
        overlay
        dark={underDusk || underPulled || underClosing}
        pauseMotion
      />

      <main>
        <Hero
          href={href}
          label={label}
          tryIt={!signedIn}
          ctaRef={heroCtaRef}
          openingRef={openingRef}
          duskRef={duskRef}
          nameRef={nameRef}
        />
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
        <Closing href={href} label={label} sectionRef={closingRef} ctaRef={closingCtaRef} />
      </main>

      <SiteFooter />
    </div>
  );
}
