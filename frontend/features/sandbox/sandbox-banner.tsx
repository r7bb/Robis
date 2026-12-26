'use client';

import { contracts } from '@robis/shared';
import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { getSyncEngine } from '../../lib/sync.ts';
import { noteSandbox } from './sandbox-cookie.ts';
import { useSandboxLikely } from './sandbox-hint.tsx';
import { endsAt } from './sandbox-model.ts';

/** How often the time left is read again, so "in a few minutes" arrives on its own. */
const TICK_MS = 60_000;

const BUTTON =
  'rounded px-1.5 py-0.5 font-medium text-content underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Above every workspace page while the account is a visitor's sandbox:
 * that it is one, when it is removed, and the two ways on from it: an
 * account of one's own, or ending it now. Ending asks once more first,
 * since it removes everything at once.
 */
export function SandboxBanner({ until }: { until: string | Date | null | undefined }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => new Date());
  const [confirming, setConfirming] = useState(false);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const likely = useSandboxLikely();
  const { t } = useT();

  // The safer choice is the one put under the keyboard when asked.
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) keep.current?.focus();
  }, [confirming]);

  useEffect(() => {
    if (!until) return;
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, [until]);

  // The note the server reads to keep this banner's room: kept true while
  // the account is a sandbox, dropped once it is known not to be one.
  useEffect(() => {
    if (until === undefined) return;
    noteSandbox(Boolean(until));
  }, [until]);

  // Not known yet, but likely: its room, unseen, so the page does not jump.
  if (until === undefined && likely) return <BannerRoom />;
  if (!until) return null;
  const ends = new Date(until);

  async function end() {
    setEnding(true);
    setError(null);
    try {
      await call(contracts['auth.endSandbox']);
      noteSandbox(false);
      // Nothing of the sandbox stays on this browser either.
      await getSyncEngine().clearLocal();
      // Away first, then the cache: cleared first, this page would refetch as nobody.
      router.replace('/');
      queryClient.clear();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t('sandbox.couldNotEnd'));
      setEnding(false);
    }
  }

  return (
    <section
      aria-label={t('sandbox.label')}
      className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-1.5 text-center text-xs text-muted"
    >
      <span>
        <Note /> <time dateTime={ends.toISOString()}>{endsAt(ends, now)}</time>.
      </span>
      {confirming ? (
        <span className="flex items-center gap-1">
          <span className="text-content">{t('sandbox.removeNow')}</span>
          <button type="button" className={BUTTON} disabled={ending} onClick={end}>
            {ending ? t('sandbox.removing') : t('sandbox.yesEnd')}
          </button>
          <button
            type="button"
            className={BUTTON}
            disabled={ending}
            onClick={() => setConfirming(false)}
            ref={keep}
          >
            {t('sandbox.keep')}
          </button>
        </span>
      ) : (
        <span className="flex items-center gap-1">
          <Link href="/login?mode=register" className={BUTTON}>
            {t('sandbox.createAccount')}
          </Link>
          <button type="button" className={BUTTON} onClick={() => setConfirming(true)}>
            {t('sandbox.endNow')}
          </button>
        </span>
      )}
      {error ? (
        <span role="alert" className="text-danger-soft">
          {error}
        </span>
      ) : null}
    </section>
  );
}

/** The banner's room, the same shape and unseen, while who you are loads. */
function BannerRoom() {
  const { t } = useT();
  return (
    <section
      aria-hidden="true"
      className="invisible flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-1.5 text-center text-xs text-muted"
    >
      <span>
        <Note /> {t('sandbox.endsTomorrow', { time: '00:00' })}.
      </span>
      <span className="flex items-center gap-1">
        <span className={BUTTON}>{t('sandbox.createAccount')}</span>
        <span className={BUTTON}>{t('sandbox.endNow')}</span>
      </span>
    </section>
  );
}

/** The words before the time: fewer on a phone. */
function Note() {
  const { t } = useT();
  return (
    <>
      <span className="sm:hidden">{t('sandbox.noteShort')}</span>
      <span className="hidden sm:inline">{t('sandbox.noteFull')}</span>
    </>
  );
}
