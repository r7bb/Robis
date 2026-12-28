'use client';

import { ArrowRightIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { MARK_TILES } from '../../components/brand/mark.ts';
import { Kbd } from '../../components/ui/kbd.tsx';
import { LOST_WAYS, lostPath, nearestPage, workspaceHome } from './lost-path.ts';
import './lost.css';

/**
 * The page for an address with nothing at it: the mark with its leg
 * slipped off the grid, the address that was asked for, and the likeliest
 * ways back. A press on the mark puts the tile back, and another knocks it
 * off again; it is the only thing on the page that moves.
 */
/** A link inside a sentence of the page. */
const INLINE_LINK =
  'rounded-sm font-medium text-content underline decoration-content/30 underline-offset-4 transition-[text-decoration-color] duration-[var(--quick)] ease-[var(--ease)] hover:decoration-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

export function Lost() {
  const pathname = usePathname();
  const path = lostPath(pathname);
  const meant = nearestPage(pathname);
  const home = workspaceHome(pathname);
  const [mended, setMended] = useState(false);

  return (
    <div className="grid items-center gap-[clamp(2.5rem,6vw,6rem)] md:grid-cols-12">
      <div className="md:order-2 md:col-span-5 md:justify-self-end">
        <button
          type="button"
          onClick={() => setMended((was) => !was)}
          aria-pressed={mended}
          aria-label={mended ? 'Knock the tile off again' : 'Put the tile back'}
          data-lost-mark=""
          data-mended={mended ? '' : undefined}
          className="block w-[clamp(9rem,28vw,20rem)] rounded-[1.75rem] p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <svg viewBox="0 0 44 32" aria-hidden="true" focusable="false" className="w-full">
            {MARK_TILES.map((tile) => (
              <path
                key={tile.name}
                d={tile.d}
                fill={tile.fill}
                data-lost-tile={tile.name === 'leg' ? 'fallen' : undefined}
              />
            ))}
          </svg>
        </button>
      </div>

      <div className="min-w-0 md:order-1 md:col-span-7">
        <h1 className="max-w-[16ch] text-balance text-[clamp(2.25rem,5vw,4.25rem)] font-semibold leading-[1.04] tracking-[-0.045em] text-content">
          This page is not on the board
        </h1>
        <p className="mt-6 max-w-[52ch] text-pretty text-lg leading-relaxed text-muted">
          Nothing lives at{' '}
          {/* Free to break anywhere: on a phone a long address would push the page wider than the screen. */}
          <code className="rounded-md [overflow-wrap:anywhere] bg-content/[0.06] px-1.5 py-0.5 font-mono text-[0.9em] text-content">
            {path}
          </code>
          . The link may be old or mistyped.
          <span className="[@media(pointer:coarse)]:hidden">
            {' '}
            Press <Kbd>/</Kbd> to search the site, or start again from one of these.
          </span>
        </p>
        {meant ? (
          <p className="mt-4 text-lg leading-relaxed text-muted">
            Did you mean{' '}
            <Link href={meant.href} className={INLINE_LINK}>
              {meant.label}
            </Link>
            ?
          </p>
        ) : null}
        {home ? (
          <p className="mt-4 text-lg leading-relaxed text-muted">
            Or go back to{' '}
            <Link href={home} className={INLINE_LINK}>
              the workspace it was in
            </Link>
            .
          </p>
        ) : null}

        <ul className="mt-10 grid max-w-[34rem] gap-2 sm:grid-cols-2">
          {LOST_WAYS.map((way, index) => (
            <li key={way.href}>
              <Link
                href={way.href}
                className={`group flex items-center justify-between gap-3 rounded-2xl border px-4 py-3.5 text-[0.9375rem] font-medium transition-[background-color,border-color,transform] duration-[var(--quick)] ease-[var(--ease)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                  index === 0
                    ? 'border-transparent bg-content text-surface hover:bg-content/90'
                    : 'border-content/15 text-content hover:border-content/30 hover:bg-content/[0.03]'
                }`}
              >
                {way.label}
                <ArrowRightIcon
                  aria-hidden="true"
                  weight="bold"
                  className="size-4 shrink-0 transition-transform duration-[var(--quick)] ease-[var(--ease)] group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
