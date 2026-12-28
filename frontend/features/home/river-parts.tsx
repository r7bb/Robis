'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { translatePlural } from '../../lib/i18n/translate.ts';
import { dayOf } from './activity-spark.tsx';
import type { Stacked } from './hero-scene.ts';

export type RiverSeries = {
  id: string;
  name: string;
  /** Its theme's accent, as `r g b`. */
  accent: string;
  /** Fourteen days, oldest first. */
  values: readonly number[];
};

/** What a day says, for the tooltip and for a screen reader stepping by keyboard. */
export function dayLine(
  index: number,
  days: number,
  series: readonly RiverSeries[],
  locale: Locale = 'en',
): string {
  const total = series.reduce((sum, s) => sum + (s.values[index] ?? 0), 0);
  const parts = series.map((s) => `${s.name} ${s.values[index] ?? 0}`).join(', ');
  const changes = translatePlural(locale, 'river.changes', total);
  return `${dayOf(index, days, locale)}: ${changes}. ${parts}`;
}

/** A dot on each band's crest for the day under the pointer, ringed so it reads over the band. */
export function DayMarkers({
  x,
  stacked,
  series,
  day,
  toY,
}: {
  x: number;
  stacked: readonly Stacked[];
  series: readonly RiverSeries[];
  day: number;
  toY: (value: number) => number;
}) {
  return (
    <g>
      {stacked.map((band) => {
        const accent = series.find((s) => s.id === band.id)?.accent;
        if (!accent) return null;
        return (
          <circle
            key={band.id}
            cx={x}
            cy={toY(band.upper[day] ?? 0)}
            r={4}
            fill={`rgb(${accent})`}
            // The page's own surface, so the dot stands apart from the band under it.
            className="stroke-surface"
            strokeWidth={2}
          />
        );
      })}
    </g>
  );
}

/** The day under the pointer: a line through it and each workspace's count, on whichever side has room. */
export function RiverTooltip({
  index,
  days,
  series,
  lit,
  pinned,
}: {
  index: number;
  days: number;
  series: readonly RiverSeries[];
  /** The workspace pointed at, marked in the list. */
  lit: string | null;
  /** Held open by a click: each workspace becomes a way to its activity. */
  pinned: boolean;
}) {
  const { t, plural, locale } = useT();
  const left = (index / (days - 1)) * 100;
  const day = series.reduce((sum, s) => sum + (s.values[index] ?? 0), 0);
  return (
    <div
      aria-hidden={pinned ? undefined : true}
      className={`absolute inset-y-0 ${pinned ? '' : 'pointer-events-none'}`}
      style={{ left: `${left}%` }}
    >
      <div
        className={`absolute inset-y-0 w-px ${pinned ? 'bg-accent-soft/70' : 'bg-content/30'}`}
      />
      <div
        className={`river-tip absolute top-0 w-max max-w-[15rem] rounded-lg border bg-raised px-3 py-2 text-xs shadow-pop ${pinned ? 'border-accent-soft/50' : 'border-line'} ${left > 55 ? 'right-2' : 'left-2'}`}
      >
        <div className="font-medium text-content">
          {dayOf(index, days, locale)}: {plural('river.changes', day)}
        </div>
        {series.map((s) => (
          <TipRow key={s.id} series={s} index={index} lit={lit === s.id} pinned={pinned} />
        ))}
        <p className="mt-1.5 text-[0.625rem] text-faint">
          {t(pinned ? 'river.pinned' : 'river.clickToPin')}
        </p>
      </div>
    </div>
  );
}

/** One workspace's count that day; pinned, a way to its activity. */
function TipRow({
  series: s,
  index,
  lit,
  pinned,
}: {
  series: RiverSeries;
  index: number;
  lit: boolean;
  pinned: boolean;
}) {
  const { t } = useT();
  const inner = (
    <>
      <span
        className="h-2 w-2 shrink-0 rounded-sm"
        style={{ backgroundColor: `rgb(${s.accent})` }}
      />
      <span className="min-w-16 truncate">{s.name}</span>
      <span className="ml-auto tabular-nums text-content">{s.values[index] ?? 0}</span>
    </>
  );
  if (!pinned) {
    return (
      <div
        className={`mt-1 flex items-center gap-2 transition-colors ${lit ? 'text-content' : 'text-muted'}`}
      >
        {inner}
      </div>
    );
  }
  return (
    <Link
      href={`/workspaces/${s.id}/insights/activity`}
      onClick={(event) => event.stopPropagation()}
      title={t('river.itsActivity', { name: s.name })}
      className="-mx-1.5 mt-0.5 flex items-center gap-2 rounded px-1.5 py-0.5 text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {inner}
      <span aria-hidden="true" className="text-faint">
        →
      </span>
    </Link>
  );
}

/**
 * The scale of the river: a faint line at the busiest day's height, its
 * count beside it, and that day marked, so a flat top reads as the busiest
 * days, not as the drawing cut off.
 */
export function PeakMarks({
  w,
  y,
  x,
  total,
}: {
  w: number;
  /** The busiest day's height. */
  y: number;
  /** The busiest day's place along the river. */
  x: number;
  total: number;
}) {
  const { t, plural } = useT();
  const label = t('river.busiest', { changes: plural('river.changes', total) });
  // Kept inside the river, whichever end the busiest day is at.
  const textX = Math.min(Math.max(x, 4), Math.max(4, w - 150));
  return (
    <g className="pointer-events-none">
      <line
        x1="0"
        y1={y}
        x2={w}
        y2={y}
        className="stroke-content/15"
        strokeDasharray="3 5"
        vectorEffect="non-scaling-stroke"
      />
      <text x={textX} y={y - 8} className="fill-current text-[0.6875rem] font-medium text-muted">
        {label}
      </text>
    </g>
  );
}

/**
 * The key to the river, and its controls: point at a workspace to light its
 * band, press it to hide or show it. The colours stay with each workspace.
 */
export function RiverLegend({
  series,
  hidden,
  onToggle,
  onLight,
}: {
  series: readonly RiverSeries[];
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onLight: (id: string | null) => void;
}) {
  const { t } = useT();
  if (series.length < 2) return null;
  return (
    // Pulled out by the buttons' own padding, so the first swatch sits on the
    // edge the axis labels above start from.
    <ul className="-mx-2.5 flex flex-wrap gap-x-1 gap-y-1" aria-label={t('river.legend')}>
      {series.map((s) => {
        const off = hidden.has(s.id);
        return (
          <li key={s.id}>
            <button
              type="button"
              aria-pressed={!off}
              title={t(off ? 'river.show' : 'river.hide', { name: s.name })}
              onClick={() => onToggle(s.id)}
              onPointerEnter={() => onLight(off ? null : s.id)}
              onPointerLeave={() => onLight(null)}
              onFocus={() => onLight(off ? null : s.id)}
              onBlur={() => onLight(null)}
              className="flex min-h-11 items-center gap-2 rounded-full px-2.5 text-sm text-muted transition-colors hover:bg-surface/60 sm:min-h-0 sm:py-1 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.97]"
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-sm border transition-colors"
                style={{
                  backgroundColor: off ? 'transparent' : `rgb(${s.accent})`,
                  borderColor: `rgb(${s.accent})`,
                }}
              />
              <span className={off ? 'line-through decoration-faint' : undefined}>{s.name}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** How much of the river shows: the two weeks, or the last week up close. */
export type RiverSpan = 14 | 7;

const SPANS: readonly { span: RiverSpan; label: MessageKey }[] = [
  { span: 14, label: 'river.twoWeeks' },
  { span: 7, label: 'river.oneWeek' },
];

/** The river's range, as two pressed-or-not buttons. */
export function RangeSwitch({
  span,
  onSpan,
}: {
  span: RiverSpan;
  onSpan: (span: RiverSpan) => void;
}) {
  const { t } = useT();
  return (
    <fieldset className="flex rounded-full border border-line bg-surface/60 p-0.5">
      <legend className="sr-only">{t('river.span')}</legend>
      {SPANS.map((choice) => (
        <button
          key={choice.span}
          type="button"
          aria-pressed={span === choice.span}
          onClick={() => onSpan(choice.span)}
          className="rounded-full px-3 py-1 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-pressed:bg-raised aria-pressed:text-content"
        >
          {t(choice.label)}
        </button>
      ))}
    </fieldset>
  );
}
