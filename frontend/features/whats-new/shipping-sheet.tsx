import { TINT_CLASSES } from '../../lib/tints.ts';
import type { Area } from '../landing/changelog.ts';
import { CHAPTER_FRAME } from '../landing/chapter-frame.ts';
import { Heatmap } from './heatmap.tsx';
import { longDate, type ShippingStats, type ShippingWeek, shortDate } from './shipping.ts';
import { AREA_TINT } from './timeline.ts';

/**
 * The dark sheet under the opening: the shipping grid, a few figures, and
 * how the entries split by area. Every figure is counted from the
 * changelog as the page is built (`shipping.ts`), never written by hand.
 */
export function ShippingSheet({
  weeks,
  stats,
  areas,
}: {
  weeks: readonly ShippingWeek[];
  stats: ShippingStats;
  areas: readonly { area: Area; count: number }[];
}) {
  const figures = [
    { label: 'Entries', value: stats.entries.toLocaleString('en-GB'), note: null },
    { label: 'Days something shipped', value: String(stats.days), note: null },
    {
      label: 'Longest run',
      value: `${stats.streak.days} ${stats.streak.days === 1 ? 'day' : 'days'}`,
      note: `in a row, to ${shortDate(stats.streak.to)}`,
    },
    {
      label: 'Busiest day',
      value: String(stats.busiest.count),
      note: `entries on ${shortDate(stats.busiest.date)}`,
    },
  ];

  return (
    <section aria-labelledby="wn-shipping" className={CHAPTER_FRAME}>
      <div
        data-on-dark=""
        className="grid gap-12 rounded-[2rem] bg-surface-deep px-[clamp(1.25rem,4vw,3.5rem)] py-[clamp(2rem,5vw,3.5rem)] lg:grid-cols-12"
      >
        <div className="min-w-0 lg:col-span-7">
          <h2
            id="wn-shipping"
            className="text-[clamp(1.9rem,3.4vw,3rem)] font-semibold leading-[1.02] tracking-[-0.04em] text-content"
          >
            Shipping, day by day
          </h2>
          <p className="mt-4 max-w-[48ch] text-pretty leading-relaxed text-muted">
            One square for each day since {longDate(stats.first)}. The brighter it is, the more
            shipped that day. Pick one to read what it brought.
          </p>
          <Heatmap weeks={weeks} />
        </div>

        <div className="flex flex-col justify-between gap-10 lg:col-span-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-8">
            {figures.map((figure) => (
              <div key={figure.label} className="border-t border-line pt-4">
                <dt className="text-sm text-muted">{figure.label}</dt>
                <dd className="mt-2 text-[clamp(2rem,3.6vw,3rem)] font-semibold leading-none tracking-[-0.04em] tabular-nums text-content">
                  {figure.value}
                </dd>
                {figure.note ? <dd className="mt-2 text-sm text-faint">{figure.note}</dd> : null}
              </div>
            ))}
          </dl>
          <AreaSplit areas={areas} total={stats.entries} />
        </div>
      </div>
    </section>
  );
}

/** One bar split by area, with each area's count written out beneath it. */
function AreaSplit({
  areas,
  total,
}: {
  areas: readonly { area: Area; count: number }[];
  total: number;
}) {
  return (
    <div>
      <p className="text-sm text-muted">By area</p>
      <div aria-hidden="true" className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full">
        {areas.map(({ area, count }) => (
          <span
            key={area}
            className={TINT_CLASSES[AREA_TINT[area]].block}
            style={{ width: `${(count / total) * 100}%`, minWidth: '0.375rem' }}
          />
        ))}
      </div>
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
        {areas.map(({ area, count }) => (
          <li key={area} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={`size-2.5 rounded-[3px] ${TINT_CLASSES[AREA_TINT[area]].block}`}
            />
            {area}
            <span className="font-mono text-xs tabular-nums text-faint">{count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
