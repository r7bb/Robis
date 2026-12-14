'use client';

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

/** The hero's own background, for the ring that keeps a marker apart from the band under it. */
const RING = '#08090c';

/** What a day says, for the tooltip and for a screen reader stepping by keyboard. */
export function dayLine(index: number, days: number, series: readonly RiverSeries[]): string {
  const total = series.reduce((sum, s) => sum + (s.values[index] ?? 0), 0);
  const parts = series.map((s) => `${s.name} ${s.values[index] ?? 0}`).join(', ');
  return `${dayOf(index, days)}: ${total} ${total === 1 ? 'change' : 'changes'}. ${parts}`;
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
            stroke={RING}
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
}: {
  index: number;
  days: number;
  series: readonly RiverSeries[];
  /** The workspace pointed at, marked in the list. */
  lit: string | null;
}) {
  const left = (index / (days - 1)) * 100;
  const day = series.reduce((sum, s) => sum + (s.values[index] ?? 0), 0);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0"
      style={{ left: `${left}%` }}
    >
      <div className="absolute inset-y-0 w-px bg-content/30" />
      <div
        className={`absolute top-0 w-max max-w-[14rem] rounded-lg border border-line bg-surface/95 px-3 py-2 text-xs shadow-[0_8px_24px_rgb(8_9_12/0.5)] ${left > 55 ? 'right-2' : 'left-2'}`}
      >
        <div className="font-medium text-content">
          {dayOf(index, days)}: {day} {day === 1 ? 'change' : 'changes'}
        </div>
        {series.map((s) => (
          <div
            key={s.id}
            className={`mt-1 flex items-center gap-2 transition-colors ${lit === s.id ? 'text-content' : 'text-muted'}`}
          >
            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: `rgb(${s.accent})` }} />
            <span className="min-w-16 truncate">{s.name}</span>
            <span className="ml-auto tabular-nums text-content">{s.values[index] ?? 0}</span>
          </div>
        ))}
      </div>
    </div>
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
  if (series.length < 2) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-x-1 gap-y-1" aria-label="Workspaces in the river">
      {series.map((s) => {
        const off = hidden.has(s.id);
        return (
          <li key={s.id}>
            <button
              type="button"
              aria-pressed={!off}
              title={off ? `Show ${s.name}` : `Hide ${s.name}`}
              onClick={() => onToggle(s.id)}
              onPointerEnter={() => onLight(off ? null : s.id)}
              onPointerLeave={() => onLight(null)}
              onFocus={() => onLight(off ? null : s.id)}
              onBlur={() => onLight(null)}
              className="flex items-center gap-2 rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-surface/60 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.97]"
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
