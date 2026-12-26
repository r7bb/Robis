import Link from 'next/link';
import { Logo } from '../../components/brand/logo.tsx';
import { REPO } from './repo.ts';

/**
 * A grouped footer, drawn once for the whole public site (`site-frame.tsx`).
 *
 * The pages once ended in a single thin row of three links, which
 * is where a site stops rather than where it ends. Grouping gives the
 * reader somewhere to go after the last section, and gives the honest
 * caveats a permanent home rather than burying them mid-page.
 *
 * Every external link carries `rel="noopener noreferrer"`. Without
 * `noopener` the opened page gets a handle on this one through
 * `window.opener` and can navigate it somewhere else.
 */

type Entry = { label: string; href: string; external?: boolean };

const GROUPS: { title: string; links: Entry[] }[] = [
  {
    title: 'Product',
    links: [
      { label: 'Overview', href: '/' },
      { label: 'How it works', href: '/how-it-works' },
      { label: 'What’s new', href: '/whats-new' },
      { label: 'Download the app', href: '/download' },
      { label: 'Try it without an account', href: '/try' },
      { label: 'Status', href: '/status' },
      { label: 'Sign in', href: '/login' },
    ],
  },
  {
    title: 'Source',
    links: [
      { label: 'Repository', href: REPO, external: true },
      {
        label: 'Architecture notes',
        href: `${REPO}/blob/main/docs/ARCHITECTURE.md`,
        external: true,
      },
      { label: 'Roadmap', href: `${REPO}/blob/main/docs/ROADMAP.md`, external: true },
    ],
  },
  {
    title: 'Built with',
    links: [
      { label: 'Bun', href: 'https://bun.sh', external: true },
      { label: 'Postgres', href: 'https://www.postgresql.org', external: true },
      { label: 'Yjs', href: 'https://yjs.dev', external: true },
    ],
  },
];

/*
 * `py-3` gives each link a finger-sized target; the list below has no gap
 * of its own, so the padding is the spacing and the footer barely grows.
 */
const LINK =
  'inline-block rounded py-3 text-sm text-faint transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

export function SiteFooter() {
  return (
    // The page's own 1400px frame, so the footer's edges line up with every
    // chapter above it rather than sitting on a narrower column of its own.
    <footer data-on-dark="" className="border-t border-line bg-surface-deep">
      <div className="mx-auto w-full max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)] py-[clamp(3rem,7vh,5rem)]">
        {/* Two columns of links even on a phone, under the name, rather than one long list. */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 text-left lg:grid-cols-4">
          <div className="col-span-2 lg:col-span-1">
            <Logo />
            <p className="mt-4 max-w-[28ch] text-sm leading-relaxed text-faint">
              A collaborative workspace that keeps working when the network does not.
            </p>
          </div>

          {GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2 className="text-sm font-semibold text-content">{group.title}</h2>

              <ul className="mt-1">
                {group.links.map((link) => (
                  <li key={link.label}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={LINK}
                      >
                        {link.label}
                      </a>
                    ) : (
                      <Link href={link.href} className={LINK}>
                        {link.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/*
          The caveat lives here on purpose. It is true on every page, and a
          reader who has scrolled this far deserves to meet it before they
          form an impression the project cannot support.
        */}
        <p className="mt-12 border-t border-line pt-6 text-xs leading-relaxed text-faint">
          Robis is a portfolio project, live at robis.me on a single computer and tested on every
          push. Nothing here is a security or compliance claim. Logos belong to their respective
          owners and are shown to say what Robis is built with.
        </p>
        <nav aria-label="Legal" className="mt-2 flex gap-6">
          <Link href="/privacy" className={LINK}>
            Privacy notice
          </Link>
          <Link href="/terms" className={LINK}>
            Terms
          </Link>
        </nav>
      </div>
    </footer>
  );
}
