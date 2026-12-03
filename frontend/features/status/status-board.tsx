'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { ago } from '../../lib/time.ts';
import { dayLabel, type Health, healthOf, percent, verdict } from './status-model.ts';

/** Read again a minute later while the page is open and in view. */
const REFRESH_MS = 60_000;

const NAMES = {
  api: { name: 'App and API', what: 'Signing in, boards, issues, documents and chat' },
  realtime: { name: 'Live updates', what: 'Changes, cursors and presence as they happen' },
  worker: { name: 'Background work', what: 'Mail, reminders, digests and agents' },
} as const;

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
    <ol className="mt-4 flex h-9 items-stretch gap-[2px]" aria-hidden="true">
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

function Row({ item }: { item: Component }) {
  const names = NAMES[item.component];
  const poorDays = item.days.filter((d) => healthOf(d.uptime) === 'poor').length;
  return (
    <li className="border-t border-line py-6 first:border-t-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <div>
          <h3 className="font-semibold text-content">{names.name}</h3>
          <p className="text-sm text-muted">{names.what}</p>
        </div>
        <p className="flex items-center gap-2 text-sm font-medium">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${item.up ? 'bg-emerald-500' : 'bg-red-500'}`}
          />
          <span className="text-content">{item.up ? 'Working' : 'Down'}</span>
        </p>
      </div>
      <Bars days={item.days} />
      <div className="mt-2 flex justify-between text-xs text-faint">
        <span>90 days ago</span>
        <span className="tabular-nums">
          {item.uptime === null ? 'No record yet' : `${percent(item.uptime)} up`}
        </span>
        <span>Today</span>
      </div>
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
      <p role="alert" className="rounded-xl border border-line bg-raised p-6 text-content">
        The status could not be read, which usually means Robis itself is down. Try again in a
        minute.
      </p>
    );
  }
  if (!status.data) {
    return <div className="h-96 animate-pulse rounded-2xl bg-raised" aria-hidden="true" />;
  }

  const components = status.data.components as Component[];
  const banner = verdict(components.map((c) => ({ name: NAMES[c.component].name, up: c.up })));
  return (
    <div>
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-5 ${
          banner.allUp
            ? 'border-emerald-500/30 bg-emerald-500/10'
            : 'border-red-500/30 bg-red-500/10'
        }`}
      >
        <p className="flex items-center gap-3 text-lg font-semibold text-content">
          <span
            aria-hidden="true"
            className={`size-3 rounded-full ${banner.allUp ? 'status-live bg-emerald-500' : 'bg-red-500'}`}
          />
          {banner.text}
        </p>
        <p className="text-sm text-muted">Checked {ago(status.data.checkedAt)}</p>
      </div>
      <ul className="mt-6 rounded-2xl border border-line bg-raised px-6">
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
    <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
      {items.map(([health, label]) => (
        <li key={health} className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-2.5 rounded-[2px] ${SHADE[health]}`} />
          {label}
        </li>
      ))}
    </ul>
  );
}
