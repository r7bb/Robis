import Link from 'next/link';
import { Logo } from '../../components/brand/logo.tsx';
import { REPO } from './repo.ts';

/**
 * The one bar across every public page: the landing page, How it works,
 * What's new, Download and Status. One link set, so moving between them
 * never changes what the top of the page offers.
 *
 * On a phone only Download and the button stay; the rest are in the footer.
 */

type NavLink = { label: string; href: string; external?: boolean; phone?: boolean };

const LINKS: readonly NavLink[] = [
  { label: "What's new", href: '/whats-new' },
  { label: 'How it works', href: '/how-it-works' },
  { label: 'Download', href: '/download', phone: true },
  { label: 'Source', href: REPO, external: true },
];

const LINK =
  'py-3 transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft rounded';

export function PublicHeader({
  cta = { href: '/start', label: 'Get started' },
  current,
  overlay = false,
  quiet = false,
}: {
  /** The button at the end. The landing page swaps it for signed-in visitors. */
  cta?: { href: string; label: string };
  /** The page this header sits on, marked as the current one. */
  current?: string;
  /** Fixed over the page instead of taking room above it: the landing's field runs under it. */
  overlay?: boolean;
  /** No surface or rule while true, so it sits lightly over the first screen. */
  quiet?: boolean;
}) {
  const place = overlay ? 'fixed inset-x-0' : 'sticky';
  const surface = quiet
    ? 'border-transparent bg-transparent'
    : 'border-line/70 bg-surface/80 backdrop-blur-xl';

  return (
    <header
      className={`${place} top-0 z-40 border-b transition-[background-color,border-color] duration-[var(--quick)] ease-[var(--ease)] ${surface}`}
    >
      <nav
        aria-label="Main"
        className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-[clamp(1rem,3vw,2.5rem)]"
      >
        <Link
          href="/"
          className="rounded text-content transition-opacity duration-[var(--micro)] ease-[var(--ease)] hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <Logo size={32} />
        </Link>

        <div className="ml-auto flex items-center gap-4 whitespace-nowrap text-sm sm:gap-5">
          {LINKS.map((link) => {
            const shown = link.phone ? '' : 'hidden sm:block';
            const here = link.href === current;
            const tone = here ? 'text-content' : 'text-muted';

            return link.external ? (
              <a
                key={link.href}
                href={link.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`${shown} ${tone} ${LINK}`}
              >
                {link.label}
              </a>
            ) : (
              <Link
                key={link.href}
                href={link.href}
                aria-current={here ? 'page' : undefined}
                className={`${shown} ${tone} ${LINK}`}
              >
                {link.label}
              </Link>
            );
          })}

          <Link
            href={cta.href}
            className="shrink-0 rounded-full bg-accent px-4 py-1.5 font-medium text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {cta.label}
          </Link>
        </div>
      </nav>
    </header>
  );
}
