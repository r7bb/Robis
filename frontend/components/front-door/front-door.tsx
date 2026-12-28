'use client';

import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { usePageTitle } from '../../lib/page-title.ts';
import { Logo } from '../brand/logo.tsx';
import { DoorPanel } from './door-panel.tsx';
import type { Door } from './doors.ts';
import './front-door.css';

/**
 * The frame of every front-door page: the form on Paper, and beside it
 * (below it on a phone) a quiet panel that says one thing about the step.
 *
 * Paper unless the device asks for dark (front-door.css). The form comes
 * first in the page, so a phone and a screen reader reach it before the
 * panel; on a phone the panel closes the screen as a short band. `min-h-[100dvh]`, not `min-h-screen`: on iOS Safari `100vh`
 * counts the area behind the address bar.
 */
export function FrontDoorFrame({
  door,
  wide = false,
  children,
}: {
  door: Door;
  /** Room for more than a short form, such as the picture picker. */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main
      data-paper=""
      data-front-door={door}
      className={`grid min-h-[100dvh] grid-rows-[1fr_auto] bg-surface text-content lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:grid-rows-none ${GeistSans.className}`}
    >
      <div className="flex flex-col px-6 py-8 sm:px-10 sm:py-10 lg:min-h-[100dvh] lg:px-16 lg:py-12">
        <div className={`mx-auto flex w-full flex-1 flex-col ${wide ? 'max-w-md' : 'max-w-sm'}`}>
          {children}
        </div>
      </div>
      <DoorPanel door={door} />
    </main>
  );
}

/**
 * A front-door page with a form: the name at the top going home, then the
 * step itself, centred in the space left.
 *
 * Where a step has its own title, the subtitle sits above it as the small
 * line saying where you are; where it does not (signing in), the subtitle
 * is the step and gets the large type.
 */
export function FrontDoor({
  door,
  title,
  subtitle,
  children,
  footer,
}: {
  door: Door;
  /** The step's own heading; left out where the subtitle says it all (signing in). */
  title?: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <FrontDoorFrame door={door}>
      {title ? <StepTitle title={title} /> : null}
      <h1>
        <Link
          href="/"
          className="inline-flex rounded text-content transition-opacity duration-[var(--micro)] ease-[var(--ease)] hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Logo />
        </Link>
      </h1>

      {/* The step: under the name on a phone, centred in the space left on a
          wide screen. Block flow inside, so links and buttons keep their own
          width as on any page. */}
      <div className="flex flex-1 flex-col pt-10 pb-2 lg:justify-center lg:pt-12">
        <div>
          <p
            className={
              title
                ? 'text-sm text-muted'
                : 'text-balance text-3xl font-semibold leading-tight tracking-tight text-content'
            }
          >
            {subtitle}
          </p>

          {title ? (
            <h2 className="mt-1 text-balance text-3xl font-semibold leading-tight tracking-tight text-content">
              {title}
            </h2>
          ) : null}

          {children}

          {footer && <div className="mt-8 text-sm text-muted">{footer}</div>}
        </div>
      </div>
    </FrontDoorFrame>
  );
}

/**
 * The tab named after the step's heading ("Reset your password · Robis").
 * Only a step with a heading renders it: signing in and signing up are
 * named by their pages on the server, and the hook with nothing to say
 * would put plain "Robis" over that.
 */
function StepTitle({ title }: { title: string }) {
  usePageTitle(title);
  return null;
}

/** The page's ground before a step is known, so nothing flashes dark then light. */
export function FrontDoorBlank() {
  return <main data-paper="" data-front-door="" className="min-h-[100dvh] bg-surface" />;
}
