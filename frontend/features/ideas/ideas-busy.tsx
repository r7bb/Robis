'use client';

import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { AUTH_LINK } from '../../components/auth-shell.tsx';
import { Logo } from '../../components/brand/logo.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * What a feedback page says when the API asks for patience: a calm note
 * in the page's own frame, not an error, with a way to try again.
 */
export function IdeasBusyPage() {
  const { t } = useT();
  return (
    <main data-paper="" className={`min-h-[100dvh] bg-surface text-content ${GeistSans.className}`}>
      <div className="mx-auto w-full max-w-2xl px-5 py-[clamp(2.5rem,8vh,5rem)] sm:px-8">
        <Link
          href="/"
          className="inline-flex rounded text-content transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <Logo wordClassName="text-base" />
        </Link>
        <h1 className="mt-12 text-balance text-[clamp(1.75rem,4.5vw,2.5rem)] font-semibold leading-[1.1] tracking-[-0.02em] text-content">
          {t('ideasPage.busyHeading')}
        </h1>
        <p className="mt-4 max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted">
          {t('ideasPage.busyNote')}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className={`${AUTH_LINK} mt-6 text-sm`}
        >
          {t('ideasPage.busyRetry')}
        </button>
      </div>
    </main>
  );
}
