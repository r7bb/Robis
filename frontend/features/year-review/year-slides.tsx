'use client';

import { type ReactNode, useEffect, useState } from 'react';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import {
  longDay,
  MONTH_NAMES,
  plural,
  type Slide,
  WEEKDAY_NAMES,
  type YearCounts,
  type YearStats,
} from './year-review-model.ts';

/** How long a number takes to count up. */
const COUNT_MS = 900;

/** Each slide's light: one hue each, low and soft behind the words. */
const GLOW: Record<Slide, string> = {
  intro: 'rgba(91,93,238,0.55)',
  days: 'rgba(16,185,129,0.42)',
  issues: 'rgba(91,93,238,0.5)',
  words: 'rgba(236,72,153,0.38)',
  rhythm: 'rgba(245,158,11,0.38)',
  summary: 'rgba(91,93,238,0.5)',
  quiet: 'rgba(148,163,184,0.35)',
};

export function slideBackground(slide: Slide): string {
  return `radial-gradient(120% 80% at 20% 0%, ${GLOW[slide]}, transparent 60%), radial-gradient(90% 60% at 100% 100%, rgba(255,255,255,0.06), transparent 60%), #0b0b0e`;
}

/**
 * A number that counts up once when its slide opens, eased to a stop;
 * still, at its value, for anyone who asked for less motion. Read out once,
 * at its value.
 */
export function CountUp({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  useEffect(() => {
    if (reduced || value === 0) {
      setShown(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / COUNT_MS);
      setShown(Math.round(value * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, reduced]);
  return (
    <>
      <span aria-hidden="true" className="tabular-nums">
        {shown.toLocaleString('en-GB')}
      </span>
      <span className="sr-only">{value.toLocaleString('en-GB')}</span>
    </>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="year-rise text-sm font-medium uppercase tracking-[0.18em] text-white/60">
      {children}
    </p>
  );
}

function Big({ value, unit }: { value: number; unit: string }) {
  return (
    <p className="year-rise mt-4 [animation-delay:80ms]">
      <span className="block text-[clamp(4.5rem,22vw,8rem)] font-semibold leading-none tracking-tighter">
        <CountUp value={value} />
      </span>
      <span className="mt-2 block text-xl font-medium text-white/80">{unit}</span>
    </p>
  );
}

function Line({ children, delay = 160 }: { children: ReactNode; delay?: number }) {
  return (
    <p
      className="year-rise mt-6 max-w-[28ch] text-lg leading-snug text-white/75"
      style={{ animationDelay: `${delay}ms` }}
    >
      {children}
    </p>
  );
}

type Props = { counts: YearCounts; stats: YearStats; title: string; place: string };

function Intro({ counts, title, place }: Props) {
  return (
    <>
      <Eyebrow>Your year in review</Eyebrow>
      <h2 className="year-rise mt-4 text-[clamp(4rem,20vw,7.5rem)] font-semibold leading-none tracking-tighter [animation-delay:80ms]">
        {counts.year}
      </h2>
      <Line>{`${title}, in ${place}.`}</Line>
      <Line delay={260}>
        <span className="text-sm text-white/50">Tap, or press the right arrow, to go on.</span>
      </Line>
    </>
  );
}

function Days({ stats }: Props) {
  return (
    <>
      <Eyebrow>Days you showed up</Eyebrow>
      <Big value={stats.activeDays} unit={stats.activeDays === 1 ? 'day' : 'days'} />
      {stats.longestRun > 1 ? (
        <Line>{`Your longest run was ${plural(stats.longestRun, 'day')} in a row.`}</Line>
      ) : null}
      {stats.busiestDay ? (
        <Line delay={260}>
          {`Your busiest was ${longDay(stats.busiestDay.day)}, with ${plural(stats.busiestDay.count, 'thing')} done.`}
        </Line>
      ) : null}
    </>
  );
}

function Issues({ counts }: Props) {
  const most = Math.max(1, ...counts.projects.map((p) => p.finished));
  return (
    <>
      <Eyebrow>Work you finished</Eyebrow>
      <Big value={counts.finished} unit={counts.finished === 1 ? 'issue done' : 'issues done'} />
      {counts.opened > 0 ? <Line>{`And ${plural(counts.opened, 'issue')} you filed.`}</Line> : null}
      {counts.projects.length > 0 ? (
        <ul className="year-rise mt-8 w-full max-w-sm space-y-3 [animation-delay:260ms]">
          {counts.projects.map((project) => (
            <li key={project.id}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="truncate text-white/85">{project.name}</span>
                <span className="tabular-nums text-white/60">{project.finished}</span>
              </div>
              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="year-bar h-full rounded-full bg-white/80"
                  style={{ width: `${(project.finished / most) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}

function Words({ counts }: Props) {
  const tiles = [
    { label: 'messages', value: counts.messages },
    { label: 'comments', value: counts.comments },
    { label: 'documents started', value: counts.documents },
    { label: 'posts', value: counts.posts },
  ].filter((tile) => tile.value > 0);
  return (
    <>
      <Eyebrow>What you had to say</Eyebrow>
      <ul className="mt-6 grid w-full max-w-sm grid-cols-2 gap-3">
        {tiles.map((tile, place) => (
          <li
            key={tile.label}
            className="year-rise rounded-2xl border border-white/10 bg-white/[0.06] p-4"
            style={{ animationDelay: `${80 + place * 90}ms` }}
          >
            <span className="block text-4xl font-semibold tracking-tight">
              <CountUp value={tile.value} />
            </span>
            <span className="mt-1 block text-sm text-white/65">{tile.label}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Rhythm({ stats }: Props) {
  const most = Math.max(1, ...stats.months);
  const month = stats.busiestMonth;
  const weekday = stats.busiestWeekday;
  return (
    <>
      <Eyebrow>Your rhythm</Eyebrow>
      {month !== null ? (
        <h2 className="year-rise mt-4 text-5xl font-semibold tracking-tight [animation-delay:80ms]">
          {MONTH_NAMES[month]}
        </h2>
      ) : null}
      <Line>was your busiest month.</Line>
      <div
        className="year-rise mt-8 flex h-32 w-full max-w-sm items-end gap-1.5 [animation-delay:220ms]"
        aria-hidden="true"
      >
        {stats.months.map((count, index) => (
          <div key={MONTH_NAMES[index]} className="flex h-full flex-1 flex-col justify-end gap-1">
            <div
              className={`year-bar-up rounded-t-[4px] ${index === month ? 'bg-white' : 'bg-white/30'}`}
              style={{
                height: `${Math.max(count > 0 ? 6 : 2, (count / most) * 100)}%`,
                animationDelay: `${260 + index * 30}ms`,
              }}
            />
            <span className="text-center text-[10px] text-white/50">
              {MONTH_NAMES[index]?.charAt(0)}
            </span>
          </div>
        ))}
      </div>
      {weekday !== null ? (
        <Line delay={420}>{`And ${WEEKDAY_NAMES[weekday]}s were your day.`}</Line>
      ) : null}
    </>
  );
}

function Quiet({ counts, place }: Props) {
  return (
    <>
      <Eyebrow>{String(counts.year)}</Eyebrow>
      <h2 className="year-rise mt-4 text-5xl font-semibold tracking-tight [animation-delay:80ms]">
        A quiet year
      </h2>
      <Line>{`Nothing of yours in ${place} this year yet. One issue, one message, and next year’s review starts writing itself.`}</Line>
    </>
  );
}

/** One slide's words and pictures, laid on its own light. */
export function SlideBody({ slide, ...props }: Props & { slide: Exclude<Slide, 'summary'> }) {
  const bodies = {
    intro: Intro,
    days: Days,
    issues: Issues,
    words: Words,
    rhythm: Rhythm,
    quiet: Quiet,
  };
  const Body = bodies[slide];
  return <Body {...props} />;
}
