'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { ago } from '../../lib/time.ts';
import { dayLabel, type Health, healthOf, NAMES, percent, verdict } from './status-model.ts';

/** Read again a minute later while the page is open and in view. */
const REFRESH_MS = 60_000;

/**
 * Green, amber and red mean the same in every theme, like the status
 * badges; each bar also says its day and figure, so colour is never the
 * only way to tell.
 */
const SHADE: Record<Health, string> = {
  good: 'bg-emerald-500',
  dipped: 'bg-amber-400',
  poor: 'bg-red-500',
  none: 'bg-line',
};

type Component = {
  component: keyof typeof NAMES;
  up: boolean;
  uptime: number | null;
  days: { day: string; uptime: number | null }[];
};

function Bars({ days }: { days: Component['days'] }) {
  return (
    <ol className="flex h-10 items-stretch gap-[2px]" aria-hidden="true">
      {days.map((d) => (
        <li
          key={d.day}
          title={`${dayLabel(d.day)}: ${d.uptime === null ? 'no record' : `${percent(d.uptime)} up`}`}
          className={`flex-1 rounded-[2px] transition-opacity hover:opacity-70 ${SHADE[healthOf(d.uptime)]}`}
        />
      ))}
    </ol>
  );
}

/** One part of Robis as a channel on the panel: its name and lamp, its 90 days on a scale, its figure. */
function Row({ item }: { item: Component }) {
  const names = NAMES[item.component];
  const poorDays = item.days.filter((d) => healthOf(d.uptime) === 'poor').length;
  return (
    <li className="grid gap-x-8 gap-y-4 border-t border-line px-[clamp(1.25rem,2.5vw,2rem)] py-7 first:border-t-0 lg:grid-cols-[minmax(0,15rem)_minmax(0,1fr)_7.5rem] lg:items-center">
      <div className="flex items-start justify-between gap-4 lg:block">
        <div>
          <h2 className="font-semibold text-content">{names.name}</h2>
          <p className="mt-0.5 text-sm text-muted">{names.what}</p>
        </div>
        <p className="flex shrink-0 items-center gap-2 text-sm font-medium lg:mt-3">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ring-4 ${item.up ? 'bg-emerald-500 ring-emerald-500/15' : 'bg-red-500 ring-red-500/15'}`}
          />
          <span className="text-content">{item.up ? 'Working' : 'Down'}</span>
        </p>
      </div>
      <div>
        <Bars days={item.days} />
        <div aria-hidden="true" data-status-scale="" className="mt-1.5 h-1.5" />
        <div className="mt-1 flex justify-between font-mono text-[0.6875rem] text-faint">
          <span>90 days ago</span>
          <span>Today</span>
        </div>
      </div>
      <p className="font-mono text-[clamp(1.35rem,2vw,1.75rem)] font-medium tabular-nums leading-none tracking-[-0.03em] text-content lg:text-right">
        {item.uptime === null ? (
          <span className="text-sm font-normal tracking-normal text-muted">No record yet</span>
        ) : (
          <>
            {percent(item.uptime)}
            <span className="ml-1.5 text-xs font-normal tracking-normal text-muted lg:ml-0 lg:mt-1.5 lg:block">
              up
            </span>
          </>
        )}
      </p>
      <p className="sr-only">
        {`${names.name}: ${item.up ? 'working now' : 'down now'}. ${
          item.uptime === null ? 'No record yet.' : `${percent(item.uptime)} up over the record.`
        } ${poorDays === 0 ? 'No day below 95%.' : `${poorDays} days below 95%.`}`}
      </p>
    </li>
  );
}

/**
 * Whether Robis is working, part by part, with the last 90 days of each.
 * The figures come from a beat each part writes a minute; a minute with
 * none counts as down, so the computer it runs on sleeping shows here too.
 */
export function StatusBoard() {
  const status = useQuery({
    queryKey: ['status'],
    queryFn: () => call(contracts['status.get']),
    refetchInterval: REFRESH_MS,
  });

  if (status.isError) {
    return (
      <p role="alert" className="rounded-[1.75rem] border border-line bg-raised p-6 text-content">
        The status could not be read, which usually means Robis itself is down. Try again in a
        minute.
      </p>
    );
  }
  if (!status.data) {
    // Still, not pulsing: a loop would run for as long as the read takes.
    return (
      <div
        aria-hidden="true"
        className="h-[30rem] rounded-[1.75rem] bg-raised/70 ring-1 ring-line"
      />
    );
  }

  const components = status.data.components as Component[];
  const banner = verdict(components.map((c) => ({ name: NAMES[c.component].name, up: c.up })));
  return (
    <div className="overflow-hidden rounded-[1.75rem] bg-raised shadow-[0_30px_70px_-50px_rgb(20_20_20/0.5)] ring-1 ring-line">
      {/* The panel's readout: the one line that matters most, with when it was read. */}
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b px-[clamp(1.25rem,2.5vw,2rem)] py-6 ${
          banner.allUp
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : 'border-red-500/30 bg-red-500/10'
        }`}
      >
        <p className="flex items-center gap-3.5 text-[clamp(1.25rem,2.2vw,1.75rem)] font-semibold tracking-[-0.025em] text-content">
          <span
            aria-hidden="true"
            className={`size-3.5 rounded-full ${banner.allUp ? 'status-live bg-emerald-500' : 'bg-red-500'}`}
          />
          {banner.text}
        </p>
        <p className="font-mono text-xs text-muted">Checked {ago(status.data.checkedAt)}</p>
      </div>
      <ul>
        {components.map((item) => (
          <Row key={item.component} item={item} />
        ))}
      </ul>
      <Legend />
    </div>
  );
}

function Legend() {
  const items: [Health, string][] = [
    ['good', '99.5% or more'],
    ['dipped', '95% to 99.5%'],
    ['poor', 'Under 95%'],
    ['none', 'No record'],
  ];
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-line bg-surface/40 px-[clamp(1.25rem,2.5vw,2rem)] py-4 text-xs text-muted">
      {items.map(([health, label]) => (
        <li key={health} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-2.5 rounded-[2px] ${SHADE[health]}`} />
          {label}
        </li>
      ))}
    </ul>
  );
}
