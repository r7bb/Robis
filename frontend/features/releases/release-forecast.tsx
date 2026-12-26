'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { basisLine, finishLine, releaseChanceLine } from '../forecast/forecast-model.ts';
import { HowWorkedOut } from '../forecast/how-worked-out.tsx';
import { useForecast } from '../forecast/use-forecast.ts';
import { ThroughputBars } from '../insights/throughput-bars.tsx';

/**
 * When a release still to ship is likely to be done: two dates from the
 * boards' own recent weeks, the chance by its day if it has one, what that
 * rests on, and the weeks themselves as Insights draws them. With too
 * little history it says so, and gives no date.
 */
export function ReleaseForecast(props: {
  workspaceId: string;
  releaseId: string;
  /** Its issues neither done nor canceled; the forecast is asked again when this moves. */
  open: number;
}) {
  // Nothing open, nothing to forecast: the bar above already says it is all done.
  return props.open > 0 ? <ForecastCard {...props} /> : null;
}

function ForecastCard({
  workspaceId,
  releaseId,
  open,
}: {
  workspaceId: string;
  releaseId: string;
  open: number;
}) {
  const forecast = useForecast(workspaceId, 'release', releaseId, open);
  const { t, locale } = useT();
  const headingId = `forecast-${releaseId}`;

  // A refresh that fails keeps the forecast already shown.
  if (!forecast.data) {
    return forecast.isError ? (
      <p role="alert" className="text-xs text-danger-soft">
        {t('forecast.failed')}
      </p>
    ) : (
      <div
        role="status"
        aria-label={t('forecast.working')}
        className="h-[6.5rem] animate-pulse rounded-lg border border-line/60 bg-surface/60 motion-reduce:animate-none"
      />
    );
  }
  const f = forecast.data;
  if (f.state === 'nothing_open') return null;
  const chance = releaseChanceLine(f, locale);
  const showBars = f.state === 'forecast' && f.history.throughput.length > 1;

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-lg border border-line/60 bg-surface/60 p-3"
    >
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          <h2 id={headingId} className="text-xs font-medium text-content">
            {t('forecast.heading')}
          </h2>
          <p className="mt-1 text-pretty text-sm font-medium tabular-nums text-content">
            {finishLine(f, locale)}
          </p>
          {chance ? <p className="mt-0.5 text-xs tabular-nums text-muted">{chance}</p> : null}
          <p className="mt-1.5 text-pretty text-xs leading-relaxed text-faint">
            {basisLine(f, locale)}
          </p>
        </div>
        {showBars ? (
          <ThroughputBars counts={f.history.throughput} since={f.history.since} locale={locale} />
        ) : null}
      </div>
      {f.state === 'forecast' ? (
        <HowWorkedOut forecast={f} kind="release" className="mt-2" locale={locale} />
      ) : null}
    </section>
  );
}
