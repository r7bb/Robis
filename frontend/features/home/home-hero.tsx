'use client';

import { type ReactNode, useSyncExternalStore } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ActivityRiver, type RiverSeries } from './activity-river.tsx';
import { greetingFor, type SparkSignal } from './describe.ts';
import { LiveNumber } from './live-number.tsx';

const noSubscription = () => () => {};

/** The browser's hour, and none while rendering on the server. */
function useHour(): number | null {
  return useSyncExternalStore(
    noSubscription,
    () => new Date().getHours(),
    () => null,
  );
}

/**
 * The top of the signed-in home, on the page's own flat surface: the
 * greeting with the live counts under it and the switch between sections,
 * beside a low river of the last two weeks across your workspaces, which
 * ripples as your teammates work (`activity-river.tsx`).
 */
export function HomeHero({
  firstName,
  series,
  spark,
  offline,
  connected,
  partial,
  here,
  waiting,
  open,
  actions,
  sections,
}: {
  firstName: string | undefined;
  series: readonly RiverSeries[];
  spark: SparkSignal | null;
  offline: boolean;
  /** Until a connection is live, nothing is said about who is here. */
  connected: boolean;
  /** Only the first few workspaces are live; say so rather than claim all. */
  partial: boolean;
  here: number;
  /** Null until the overview loads: a 0 then would count up as a rise. */
  waiting: number | null;
  open: number | null;
  actions: ReactNode;
  /** The switch between the home's sections, under the sentence. */
  sections?: ReactNode;
}) {
  // In the browser's time zone, so never during the server render, which
  // would not match it.
  const hour = useHour();
  const { t, plural, locale } = useT();
  const greeting = `${hour === null ? t('home.welcomeBack') : greetingFor(hour, locale)}${firstName ? `, ${firstName}` : ''}`;

  return (
    <section className="bg-surface">
      <div className="mx-auto max-w-7xl px-4 pb-6 pt-4 sm:px-6">
        {/* Search, the Inbox and you, as a workspace's top bar ends. */}
        <div className="flex items-center justify-end gap-2 sm:gap-3">{actions}</div>

        <div className="mt-4 grid items-end gap-6 lg:grid-cols-[1fr_1.1fr] lg:gap-10">
          <div>
            <h1
              id="workspaces-heading"
              tabIndex={-1}
              className="text-2xl font-medium tracking-tight text-content focus:outline-none"
            >
              {greeting}
            </h1>

            <p className="mt-1 max-w-2xl text-sm text-muted">
              <WhoIsHere connected={connected} partial={partial} here={here} />,{' '}
              <span className="text-content">
                <Count value={waiting} />
              </span>{' '}
              {plural('home.waitOnYou', waiting ?? 0)}{' '}
              <span className="text-content">
                <Count value={open} />
              </span>{' '}
              {t('home.openAcross')}
            </p>
            {sections ? <div className="mt-4">{sections}</div> : null}
          </div>
          <ActivityRiver series={series} spark={spark} offline={offline} />
        </div>
      </div>
    </section>
  );
}

/** A live count once it is known, "…" before. */
function Count({ value }: { value: number | null }) {
  return value === null ? <>…</> : <LiveNumber value={value} />;
}

/** The first clause of the hero's sentence: who else is here, truthfully. */
function WhoIsHere({
  connected,
  partial,
  here,
}: {
  connected: boolean;
  partial: boolean;
  here: number;
}) {
  const { t, plural } = useT();
  if (!connected) return <>{t('home.connecting')}</>;
  if (here === 0) return <>{t(partial ? 'home.nobodyInFirstSix' : 'home.justYou')}</>;
  return (
    <>
      <span className="text-content">
        <LiveNumber value={here} />
      </span>{' '}
      {plural('home.hereNow', here)}
      {partial ? ` ${t('home.inFirstSix')}` : ''}
    </>
  );
}
