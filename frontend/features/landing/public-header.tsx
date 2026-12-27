import Link from 'next/link';
import { Logo } from '../../components/brand/logo.tsx';
import { MotionToggle } from './motion-toggle.tsx';
import { REPO } from './repo.ts';
import { SiteSearch } from './site-palette.tsx';
import { TRY_IT, type WayIn } from './ways-in.ts';

/**
 * The public pages' header: one floating pill with the mark and name, the
 * other pages, and the way in. On the landing page the logo waits while the
 * opening's giant name holds the first screen, and takes over from it as
 * the name docks (`hero.css`); everywhere else it shows at full strength.
 *
 * Frosted over whatever scrolls under it. On the landing page it turns
 * dark while the dark chapter is behind it (`dark`), so it never sits as a
 * pale bar over a black page.
 *
 * On a phone only Download and the button stay, and on the narrowest only
 * the button; the rest are in the footer. The landing adds Pause motion,
 * which stays at every width, since its motion runs at every width.
 *
 * From a large screen up a keycap opens the site palette (`site-palette.tsx`),
 * which Cmd K, Ctrl K or a slash open at any width.
 */

type NavLink = { label: string; href: string; external?: boolean; phone?: boolean };

const LINKS: readonly NavLink[] = [
  { label: 'What’s new', href: '/whats-new' },
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Download', href: '/download', phone: true },
  { label: 'Source', href: REPO, external: true },
];

const LINK =
  'py-3 transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft rounded';

export function PublicHeader({
  cta = TRY_IT,
  ctaHidden = false,
  current,
  overlay = false,
  dark = false,
  pauseMotion = false,
}: {
  /**
   * The button at the end: Try it first, which needs no account, while
   * signing up needs an invite code (`ways-in.ts`). The landing page swaps
   * it for signed-in visitors.
   */
  cta?: WayIn;
  /**
   * Put the button away, while the page shows the same way in itself, so
   * one is never on screen twice. It folds out of the pill rather than
   * leaving a gap, and is out of the tab order while gone.
   */
  ctaHidden?: boolean;
  /** The page this header sits on, marked as the current one. */
  current?: string;
  /** Fixed over the page instead of taking room above it: the landing's hero runs under it. */
  overlay?: boolean;
  /** Dark glass and light words, for while a dark section is behind it. */
  dark?: boolean;
  /** Offer Pause motion, on the page whose parts move by themselves. */
  pauseMotion?: boolean;
}) {
  const place = overlay ? 'fixed inset-x-0' : 'sticky';
  // Light glass, so the page shows through it blurred; solid where the
  // visitor asked for less transparency.
  // At night the focus ring turns the bright lime: the day's olive is too faint on dark glass.
  const glass = dark
    ? 'border-[rgb(250_250_248/0.16)] bg-[rgb(20_20_20/0.55)] [@media(prefers-reduced-transparency:reduce)]:bg-[rgb(20_20_20)] text-[rgb(250_250_248)] [--accent-soft:200_242_74]'
    : 'border-content/15 bg-surface/55 text-content [@media(prefers-reduced-transparency:reduce)]:bg-surface';
  const quietLink = dark ? 'text-[rgb(250_250_248/0.86)]' : 'text-muted';
  const loudLink = dark ? 'text-[rgb(250_250_248)]' : 'text-content';
  const button = dark
    ? 'bg-[rgb(250_250_248)] text-[rgb(20_20_20)] hover:bg-[rgb(230_230_226)]'
    : 'bg-accent text-accent-contrast hover:bg-accent-hover';

  return (
    <header className={`${place} top-0 z-40 px-[clamp(0.75rem,2vw,1.5rem)] pt-3`}>
      <nav
        aria-label="Main"
        // The right edge hugs the round button; with the button tucked away
        // the last link keeps the same room as the logo on the left.
        className={`mx-auto flex h-14 max-w-[1400px] items-center gap-6 rounded-full border pl-5 backdrop-blur-xl backdrop-saturate-150 transition-[background-color,border-color,color,padding] duration-[var(--quick)] ease-[var(--ease)] ${ctaHidden ? 'pr-5' : 'pr-2'} ${glass}`}
      >
        <Link
          href="/"
          className="rounded transition-opacity duration-[var(--micro)] ease-[var(--ease)] hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <Logo wordClassName="text-lg" dock />
        </Link>

        <div className="ml-auto flex items-center gap-4 whitespace-nowrap text-sm sm:gap-6">
          {pauseMotion ? <MotionToggle dark={dark} /> : null}
          {LINKS.map((link) => {
            // The narrowest phones keep only the button: Download is in the footer.
            const shown = link.phone ? 'hidden min-[420px]:block' : 'hidden sm:block';
            const here = link.href === current;
            const tone = here ? loudLink : quietLink;
            const hover = dark ? 'hover:text-[rgb(250_250_248)]' : 'hover:text-content';

            return link.external ? (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${shown} ${tone} ${hover} ${LINK}`}
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.href}
                href={link.href}
                aria-current={here ? 'page' : undefined}
                className={`${shown} ${tone} ${hover} ${LINK}`}
              >
                {link.label}
              </Link>
            );
          })}

          <SiteSearch dark={dark} />

          <div
            data-cta-hidden={ctaHidden ? '' : undefined}
            className={`grid transition-[grid-template-columns,opacity,visibility,margin] duration-[var(--quick)] ease-[var(--ease)] ${ctaHidden ? '-ml-4 invisible grid-cols-[0fr] opacity-0 sm:-ml-6' : 'grid-cols-[1fr]'}`}
          >
            {/* Room for the focus ring, which the fold would otherwise clip. */}
            <div className="-m-1 min-w-0 overflow-hidden p-1">
              <Link
                href={cta.href}
                className={`block shrink-0 rounded-full px-5 py-2.5 font-medium transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${button}`}
              >
                {cta.label}
              </Link>
            </div>
          </div>
        </div>
      </nav>
    </header>
  );
}
