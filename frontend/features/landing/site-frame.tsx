'use client';

import { GeistSans } from 'geist/font/sans';
import { usePathname } from 'next/navigation';
import {
  type CSSProperties,
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from 'react';
import { SiteFooter } from './footer.tsx';
import { PublicHeader } from './public-header.tsx';
import { currentLink, isSitePage } from './site-pages.ts';

/**
 * One website, not separate pages: on the site's pages (`site-pages.ts`)
 * the header and the footer are drawn here, once, around whatever page is
 * open. Moving from one page to another changes only the middle, which
 * fades in (`template.tsx`), while the header stays where it is, with the
 * link for the new page lit.
 *
 * A page tells the header what only it knows through `useSiteFrame`: that
 * a dark section is behind it, or that its own button is on screen so the
 * header's can step aside. The home page also puts its marks on the frame
 * (the name showing, motion paused), since its styles reach the header's
 * logo through them.
 *
 * Every other path (the app, the ways in) passes straight through.
 */

type HeaderOptions = {
  cta?: { href: string; label: string };
  ctaHidden?: boolean;
  dark?: boolean;
};

/** Marks for the frame itself, as `data-` attributes: present (`''`) or not. */
type FrameMarks = Partial<Record<`data-${string}`, '' | undefined>>;

type FrameState = { path: string; header: HeaderOptions; marks: FrameMarks };

const SetFrame = createContext<((state: FrameState | null) => void) | null>(null);

/**
 * Tell the shared header what this page needs. Cleared when the page goes,
 * so the next page starts from a plain header.
 */
export function useSiteFrame(header: HeaderOptions, marks: FrameMarks = {}): void {
  const set = useContext(SetFrame);
  const path = usePathname() ?? '';
  // Compared as text, so a page re-rendering with the same wishes changes nothing.
  const wanted = JSON.stringify({ header, marks });
  // Before paint, so the header never shows one frame of the plain version.
  useLayoutEffect(() => {
    if (!set) return;
    set({ path, ...(JSON.parse(wanted) as Omit<FrameState, 'path'>) });
  }, [set, path, wanted]);
  // Also a layout effect: a leaving page's layout cleanup runs before the
  // arriving page's layout effect, so the new wishes are never wiped.
  useLayoutEffect(() => {
    if (!set) return;
    return () => set(null);
  }, [set]);
}

export function SiteFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState<FrameState | null>(null);
  const site = isSitePage(path);
  // Wishes left by the page before are ignored until the new page says its own.
  const own = state !== null && state.path === path ? state : null;
  const home = path === '/';

  useEffect(() => {
    if (!site) setState(null);
  }, [site]);

  if (!site) return <SetFrame.Provider value={setState}>{children}</SetFrame.Provider>;

  return (
    <SetFrame.Provider value={setState}>
      <div
        data-paper=""
        data-site=""
        data-landing={home ? '' : undefined}
        {...own?.marks}
        // The header's logo takes its cue from the home page's opening timeline.
        style={home ? ({ timelineScope: '--opening, --pulled' } as CSSProperties) : undefined}
        className={`min-h-[100dvh] bg-surface ${GeistSans.className}`}
      >
        <PublicHeader
          current={currentLink(path)}
          overlay={home}
          pauseMotion={home}
          cta={own?.header.cta}
          ctaHidden={own?.header.ctaHidden ?? false}
          dark={own?.header.dark ?? false}
        />
        {children}
        <SiteFooter />
      </div>
    </SetFrame.Provider>
  );
}
