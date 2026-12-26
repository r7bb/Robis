'use client';

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { useBoxSize } from '../../lib/use-box-size.ts';
import { useReducedMotion } from '../landing/use-scroll.ts';
import type { SparkSignal } from './describe.ts';
import { areaPath, type Stacked, stackSeries, topPath } from './hero-scene.ts';
import {
  bandAt,
  busiestDay,
  crestRoom,
  lastDays,
  riverColours,
  riverKey,
  toggleShown,
} from './river-model.ts';
import {
  DayMarkers,
  dayLine,
  PeakMarks,
  RangeSwitch,
  RiverLegend,
  type RiverSeries,
  type RiverSpan,
  RiverTooltip,
} from './river-parts.tsx';
import { usePinnedDay } from './use-pinned-day.ts';
import { useRiverRise } from './use-river-rise.ts';

export type { RiverSeries } from './river-parts.tsx';

/** The size it is drawn at before it has been measured: the first paint, stretched to fit. */
const FALLBACK = { width: 600, height: 80 } as const;
const RIPPLE_MS = 1300;
const NO_ONE: ReadonlySet<string> = new Set();

/**
 * Two weeks of your team's activity as a river: one band per workspace,
 * each in its own colour from a fixed, colour-blind-safe order
 * (`RIVER_COLOURS`), stacked, so you can see when the team was busy and
 * where. Drawn at its real size, so it keeps its shape as the window or
 * the layout around it changes, with room above the busiest day. Point at
 * a day (or step with the arrow keys) for its counts and a dot on each
 * crest; point at a band or its name to light it, and press a name to hide
 * or show it. A live event sends a ripple out from today's edge of its
 * workspace's band. Offline, it greys. The bands rise in on the first
 * home of a session only. Still under reduced motion.
 */
export function ActivityRiver({
  series: given,
  spark,
  offline,
}: {
  series: readonly RiverSeries[];
  spark: SparkSignal | null;
  offline: boolean;
}) {
  const series = riverColours(given);
  const { locale } = useT();
  const reduced = useReducedMotion();
  const rise = useRiverRise();
  const [plot, measured] = useBoxSize<HTMLDivElement>();
  const [hovered, setHovered] = useState<number | null>(null);
  const [byKeys, setByKeys] = useState(false);
  const [pointed, setPointed] = useState<string | null>(null);
  const [named, setNamed] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(NO_ONE);
  const [ripple, setRipple] = useState<{ seq: number; top: number; accent: string } | null>(null);
  const [pinned, setPinned] = usePinnedDay(plot);

  const { width: w, height: h } = measured ?? FALLBACK;
  const [span, setSpan] = useState<RiverSpan>(14);
  const shown = lastDays(series, span).filter((s) => !hidden.has(s.id));
  const days = shown[0]?.values.length ?? span;
  const stacked = stackSeries(shown);
  const tops = stacked.at(-1)?.upper ?? Array<number>(days).fill(0);
  const peak = Math.max(1, ...tops);
  const room = crestRoom(h);
  const scale = (v: number) => (v / peak) * (h - room);
  const xs = Array.from({ length: days }, (_, i) => (i / (days - 1)) * w);
  const total = tops.reduce((sum, n) => sum + n, 0);
  const lit = named ?? pointed;
  // A pinned day stays shown while the pointer wanders.
  const shownDay = pinned ?? hovered;
  const busiest = busiestDay(tops);

  // Read by the ripple effect, which runs on a new event, not on new data.
  const latest = useRef({ stacked, shown, scale, h });
  latest.current = { stacked, shown, scale, h };

  // A ripple from today's edge of the event's band, as a share of the height.
  useEffect(() => {
    if (!spark || reduced) return;
    const { stacked: bands, shown: all, scale: toHeight, h: height } = latest.current;
    const band = bands.find((s) => s.id === spark.workspaceId);
    const at = all.find((s) => s.id === spark.workspaceId);
    if (!band || !at) return;
    const top = 1 - toHeight(band.upper.at(-1) ?? 0) / height;
    setRipple({ seq: spark.seq, top: Math.min(0.96, top), accent: at.accent });
    const timer = setTimeout(() => setRipple(null), RIPPLE_MS);
    return () => clearTimeout(timer);
  }, [spark, reduced]);

  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    const day = Math.max(0, Math.min(days - 1, Math.round(share * (days - 1))));
    const fromBottom = box.bottom - event.clientY;
    setByKeys(false);
    setHovered(day);
    setPointed(bandAt(stacked, day, (fromBottom / Math.max(1, box.height - room)) * peak));
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = riverKey(event.key, { hovered, pinned, days, quiet: total === 0 });
    if (!next) return;
    if (event.key !== 'Escape') event.preventDefault();
    setHovered(next.hovered);
    setPinned(next.pinned);
    setByKeys(next.byKeys);
  };

  const leave = () => {
    setHovered(null);
    setPointed(null);
  };

  const summary = riverSummary(shown, days, total, locale);

  return (
    <div
      className={`home-river transition-[filter,opacity] duration-500 ${offline ? 'opacity-50 grayscale' : ''}`}
    >
      {/* biome-ignore lint/a11y/useSemanticElements: a chart the arrow keys step through, named by its summary, not a form */}
      <div
        ref={plot}
        role="group"
        aria-label={summary}
        tabIndex={total === 0 ? -1 : 0}
        onPointerMove={onMove}
        onPointerLeave={leave}
        onKeyDown={onKey}
        onClick={() => {
          if (total === 0 || hovered === null) return;
          setPinned((was) => (was === hovered ? null : hovered));
        }}
        onBlur={() => byKeys && setHovered(null)}
        className="relative h-[clamp(4rem,10vh,6rem)] w-full touch-pan-y rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio={measured ? 'xMidYMid meet' : 'none'}
          className="absolute inset-0 block h-full w-full overflow-visible"
        >
          <line
            x1="0"
            y1={h}
            x2={w}
            y2={h}
            className="stroke-line"
            vectorEffect="non-scaling-stroke"
          />
          <RiverBands
            rises={rise.rises}
            onRisen={rise.settle}
            stacked={stacked}
            shown={shown}
            xs={xs}
            h={h}
            scale={scale}
            lit={lit}
          />
          {measured && total > 0 ? (
            <RiverMarks
              w={w}
              h={h}
              xs={xs}
              scale={scale}
              stacked={stacked}
              shown={shown}
              busiest={busiest}
              day={shownDay}
            />
          ) : null}
        </svg>

        {total === 0 && (
          <p className="absolute inset-x-0 bottom-6 text-center text-sm text-faint">
            A quiet two weeks. Activity in your workspaces flows in here.
          </p>
        )}

        {ripple && (
          <span
            key={ripple.seq}
            aria-hidden="true"
            className="home-ripple pointer-events-none absolute right-0 h-4 w-4 -translate-y-1/2 translate-x-1/2 rounded-full border-2"
            style={{ top: `${ripple.top * 100}%`, borderColor: `rgb(${ripple.accent})` }}
          />
        )}

        {shownDay !== null && total > 0 && (
          <RiverTooltip
            index={shownDay}
            days={days}
            series={shown}
            lit={lit}
            pinned={pinned !== null}
          />
        )}
        <p aria-live="polite" className="sr-only">
          {byKeys && hovered !== null ? dayLine(hovered, days, shown, locale) : ''}
        </p>
      </div>

      <RiverFooter
        span={span}
        series={series}
        hidden={hidden}
        onToggle={(which) => setHidden((was) => toggleShown(was, which, series.length))}
        onLight={setNamed}
        onSpan={(next) => {
          setSpan(next);
          setHovered(null);
          setPinned(null);
        }}
      />
    </div>
  );
}

/** What the river says to a screen reader: each workspace's two weeks, and how to step through it. */
function riverSummary(
  shown: readonly RiverSeries[],
  days: number,
  total: number,
  locale: Locale = 'en',
): string {
  if (total === 0) return translate(locale, 'river.none', { count: days });
  const each = shown.map((s) => `${s.name} ${s.values.reduce((a, b) => a + b, 0)}`).join(', ');
  return translate(locale, 'river.summary', { count: days, each });
}

/** Each band's fill: light enough that the outlines carry the shape. */
const BAND_FILL = 0.3;

/**
 * One band per shown workspace, a light fill under a fine outline; the one
 * lit kept bright and its outline drawn bolder, the rest dimmed. They rise
 * in together, once, when `rises` and there is activity to show.
 */
function RiverBands({
  rises,
  onRisen,
  stacked,
  shown,
  xs,
  h,
  scale,
  lit,
}: {
  rises: boolean;
  onRisen: () => void;
  stacked: readonly Stacked[];
  shown: readonly RiverSeries[];
  xs: readonly number[];
  h: number;
  scale: (v: number) => number;
  lit: string | null;
}) {
  // Not while the data is on its way: the rise is of the real fortnight.
  const loaded = stacked.some((band) => band.upper.some((v) => v > 0));
  return (
    <g className={rises && loaded ? 'home-river-rise' : undefined} onAnimationEnd={onRisen}>
      {stacked.map((band, i) => (
        <g
          key={band.id}
          className="transition-opacity duration-300"
          style={{ opacity: lit && lit !== band.id ? 0.3 : 1 }}
        >
          <path
            d={areaPath(xs, band.upper.map(scale), band.lower.map(scale), h)}
            fill={`rgb(${shown[i]!.accent})`}
            fillOpacity={BAND_FILL}
          />
          <path
            d={topPath(xs, band.upper.map(scale), h)}
            fill="none"
            stroke={`rgb(${shown[i]!.accent})`}
            strokeWidth={lit === band.id ? 2 : 1.5}
            vectorEffect="non-scaling-stroke"
          />
        </g>
      ))}
    </g>
  );
}

/** Over the bands: the busiest day's line and label, and a dot on each crest for the day shown. */
function RiverMarks({
  w,
  h,
  xs,
  scale,
  stacked,
  shown,
  busiest,
  day,
}: {
  w: number;
  h: number;
  xs: readonly number[];
  scale: (v: number) => number;
  stacked: readonly Stacked[];
  shown: readonly RiverSeries[];
  busiest: { day: number; total: number } | null;
  day: number | null;
}) {
  return (
    <>
      {busiest ? (
        <PeakMarks
          w={w}
          y={h - scale(busiest.total)}
          x={xs[busiest.day] ?? 0}
          total={busiest.total}
        />
      ) : null}
      {day === null ? null : (
        <DayMarkers
          x={xs[day] ?? 0}
          stacked={stacked}
          series={shown}
          day={day}
          toY={(v) => h - scale(v)}
        />
      )}
    </>
  );
}

/** Under the river: how far back it goes, the key to its workspaces, and the range to show. */
function RiverFooter({
  span,
  series,
  hidden,
  onToggle,
  onLight,
  onSpan,
}: {
  span: RiverSpan;
  series: readonly RiverSeries[];
  hidden: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onLight: (id: string | null) => void;
  onSpan: (span: RiverSpan) => void;
}) {
  const { t } = useT();
  return (
    <>
      <div className="mt-2 flex justify-between text-xs text-faint">
        <span>{t(span === 14 ? 'river.twoWeeksAgo' : 'river.weekAgo')}</span>
        <span>{t('river.today')}</span>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <RiverLegend series={series} hidden={hidden} onToggle={onToggle} onLight={onLight} />
        <RangeSwitch span={span} onSpan={onSpan} />
      </div>
    </>
  );
}
