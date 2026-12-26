'use client';

import { useEffect, useRef, useState } from 'react';
import { BUILD_ID, isNewBuild, servedBuild } from '../lib/build-version.ts';
import { useT } from '../lib/i18n/locale-context.tsx';

/** How often a page left showing looks again, besides each time it comes back into view. */
const LOOK_EVERY_MS = 15 * 60_000;

/** The build the server runs now, or null when it cannot be asked (offline, restarting). */
async function serverBuild(): Promise<string | null> {
  try {
    const answer = await fetch('/version', { cache: 'no-store' });
    return answer.ok ? servedBuild(await answer.json()) : null;
  } catch {
    return null;
  }
}

/**
 * Says so when a newer Robis has been deployed while this page was open,
 * with a button to load it. It looks when the page comes back into view,
 * when the connection returns, and every so often while it is showing;
 * never while hidden, so a phone in a pocket does no work for it.
 */
export function UpdateReady() {
  const [ready, setReady] = useState<string | null>(null);
  // Put away with Later: not asked again about that same version while the page stays open.
  const dismissed = useRef<string | null>(null);

  useEffect(() => {
    if (BUILD_ID === 'dev') return;
    let live = true;
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const served = await serverBuild();
      if (live && isNewBuild(BUILD_ID, served) && served !== dismissed.current) setReady(served);
    };
    const onVisible = () => void look();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onVisible);
    const timer = window.setInterval(onVisible, LOOK_EVERY_MS);
    return () => {
      live = false;
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onVisible);
      window.clearInterval(timer);
    };
  }, []);

  // The status is always there, empty until news comes: one that arrives already
  // holding its words is often not read out.
  return (
    <div role="status" data-print-hide="">
      {ready ? (
        <ReadyNote
          onLater={() => {
            dismissed.current = ready;
            setReady(null);
          }}
        />
      ) : null}
    </div>
  );
}

function ReadyNote({ onLater }: { onLater: () => void }) {
  const { t } = useT();
  return (
    <div className="fixed inset-x-3 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 mx-auto flex max-w-sm items-center gap-3 rounded-2xl border border-line bg-raised px-4 py-3 text-sm text-content shadow-xl md:bottom-6 md:left-auto md:right-6 md:mx-0">
      <span className="min-w-0 flex-1">{t('update.ready')}</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('update.reload')}
      </button>
      <button
        type="button"
        onClick={onLater}
        className="shrink-0 rounded-lg px-2 py-1.5 text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('update.later')}
      </button>
    </div>
  );
}
