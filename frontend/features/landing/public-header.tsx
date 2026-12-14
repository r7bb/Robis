import Link from 'next/link';
import { Logo } from '../../components/brand/logo.tsx';

/** The bar across the public pages (What's new, Status): the mark home, and the way in. */
export function PublicHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-surface/80 backdrop-blur-xl">
      <nav className="mx-auto flex h-16 max-w-[1400px] items-center gap-6 px-[clamp(1rem,3vw,2.5rem)]">
        <Link
          href="/"
          className="text-content transition-opacity duration-[var(--micro)] ease-[var(--ease)] hover:opacity-80"
        >
          <Logo size={32} />
        </Link>

        <div className="ml-auto flex items-center gap-4 whitespace-nowrap text-sm sm:gap-5">
          <Link
            href="/"
            // The mark already goes home; on a phone the room is the button's.
            className="hidden text-muted transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content sm:block"
          >
            Overview
          </Link>
          <Link
            href="/how-it-works"
            className="hidden text-muted transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content sm:block"
          >
            How it works
          </Link>
          <Link
            href="/download"
            className="text-muted transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:text-content"
          >
            Download
          </Link>
          <Link
            href="/start"
            className="shrink-0 rounded-full bg-accent px-4 py-1.5 font-semibold text-accent-contrast transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            Get started
          </Link>
        </div>
      </nav>
    </header>
  );
}
