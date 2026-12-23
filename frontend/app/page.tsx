'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { GeistSans } from 'geist/font/sans';
import { Answers } from '../features/landing/answers.tsx';
import { Faq } from '../features/landing/faq.tsx';
import { Features } from '../features/landing/features.tsx';
import { SiteFooter } from '../features/landing/footer.tsx';
import { Hero } from '../features/landing/hero.tsx';
import { PublicHeader } from '../features/landing/public-header.tsx';
import { Pulled } from '../features/landing/pulled.tsx';
import { Closing } from '../features/landing/sections.tsx';
import { useUnderHeader } from '../features/landing/use-scroll.ts';
import { call } from '../lib/api.ts';

/**
 * The landing page, one story in one scroll:
 *
 * 1. Paper and dots: what Robis is, with the tiles turning under the mark.
 * 2. The page goes dark and the questions a team asks all day pile up.
 * 3. A lime circle opens into the answer, with the real app behind tabs.
 * 4. What it does, card by card, each with a piece of the real app.
 * 5. Questions, then a dark band with the way in.
 *
 * The engineering chapters (the live paragraph, the stack, the decisions)
 * live on How it works, where a reader who wants them goes looking.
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

  const signedIn = data?.signedIn === true;
  // A visitor gets the short intro first; it ends on the sign-up form.
  const href = signedIn ? '/workspaces' : '/start';
  const label = signedIn ? 'Open your workspaces' : 'Get started';

  return (
    // Geist on the public pages only. The signed-in app keeps the system
    // font it was designed in.
    <div className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      <PublicHeader cta={{ href, label }} current="/" overlay dark={underPulled || underClosing} />

      <main>
        <Hero href={href} label={label} tryIt={!signedIn} />
        <Pulled stageRef={pulledRef} />
        <Answers />
        <Features />
        <Faq />
        <Closing href={href} label={label} sectionRef={closingRef} />
      </main>

      <SiteFooter />
    </div>
  );
}
