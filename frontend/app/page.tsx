'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { GeistSans } from 'geist/font/sans';
import { Faq } from '../features/landing/faq.tsx';
import { SiteFooter } from '../features/landing/footer.tsx';
import { Hero } from '../features/landing/hero.tsx';
import { OfflineStory } from '../features/landing/offline-story.tsx';
import { PublicHeader } from '../features/landing/public-header.tsx';
import { PulledAway } from '../features/landing/pulled-away.tsx';
import { SayIt } from '../features/landing/say-it.tsx';
import {
  Capabilities,
  Closing,
  Decisions,
  Documents,
  Stack,
} from '../features/landing/sections.tsx';
import { useScrolled } from '../features/landing/use-scroll.ts';
import { call } from '../lib/api.ts';

/**
 * The landing page.
 *
 * This route used to bounce straight to `/login`, so anyone arriving from
 * the repository met a password field and had to take the architecture on
 * faith. It now walks through the product: what it is, what happens when
 * the network dies, what it measures, and why it is built the way it is.
 *
 * Every figure is measured and every screenshot is the real app. There is
 * no customer logo wall, because Robis has no customers and inventing some
 * would be the one dishonest thing on a page like this.
 */
export default function Home() {
  // Whether you are signed in, as a plain yes or no: a visitor's console
  // meets no 401, and the page renders either way.
  const { data } = useQuery({
    queryKey: ['session'],
    queryFn: () => call(contracts['auth.session']),
    retry: false,
  });

  const [sentinel, scrolled] = useScrolled();

  const signedIn = data?.signedIn === true;
  // A visitor gets the short intro first; it ends on the sign-up form.
  const href = signedIn ? '/workspaces' : '/start';
  const label = signedIn ? 'Open your workspaces' : 'Get started';

  return (
    // Geist on the landing page only. The wordmark needs a heavy grotesk to
    // read as deliberate, and the system stack renders it differently on
    // every OS. The signed-in app keeps the system font it was designed in.
    <div className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}>
      {/*
       * The header is there from the first screen, so the way in and the
       * other pages never wait on the name's letters. It floats over the
       * field without a surface while the name is on screen, and takes its
       * surface and rule once the name has scrolled away (`scrolled` flips
       * when the sentinel under the stage leaves the top of the viewport).
       */}
      <PublicHeader cta={{ href, label }} current="/" overlay quiet={!scrolled} />

      <main>
        <Hero href={href} label={label} tryIt={!signedIn} sentinel={sentinel} />
        <PulledAway />
        <OfflineStory />
        <Documents />
        <Capabilities />
        <Decisions />
        {/* Next to the decisions: what the page just argued against is
            exactly what is missing from this list. */}
        <Stack />
        <SayIt />
        <Faq />
        <Closing href={href} label={label} />
      </main>

      <SiteFooter />
    </div>
  );
}
