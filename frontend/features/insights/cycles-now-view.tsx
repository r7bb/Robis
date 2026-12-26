'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { localToday } from '../../lib/due-date.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref } from '../../lib/links.ts';
import { cycleLine, doneShare } from './cycles-now-model.ts';

/**
 * Every board's running cycle in one place, as teams with several boards
 * asked for: done of planned, the days left, what was added mid-cycle and
 * what was carried on from earlier ones, each opening its board filtered to
 * that cycle. Nothing at all while no board has one running.
 */
export function CyclesNowSection({ workspaceId }: { workspaceId: string }) {
  const { t, locale } = useT();
  const today = localToday();
  const running = useQuery({
    queryKey: ['cycles-current', workspaceId, today],
    queryFn: () => call(contracts['cycles.current'], { params: { workspaceId }, query: { today } }),
  });
  const cycles = running.data?.cycles ?? [];
  if (cycles.length === 0) return null;

  return (
    <section aria-labelledby="cycles-now-heading" className="mt-10">
      <h2 id="cycles-now-heading" className="text-sm font-semibold text-content">
        {t('insights.cycles.heading')}
      </h2>
      <p className="mt-1 text-xs text-faint">{t('insights.cycles.lead')}</p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {cycles.map((cycle) => {
          const share = doneShare(cycle);
          return (
            <li key={cycle.id}>
              <Link
                href={boardHref(workspaceId, cycle.projectId, { filter: { cycleId: cycle.id } })}
                className="block rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card transition-[border-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:border-accent-soft/60 motion-safe:hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate text-sm text-content">{cycle.name}</span>
                  <span className="shrink-0 text-xs text-faint">{cycle.projectName}</span>
                </span>
                <span
                  className="mt-1.5 block h-1.5 rounded-full bg-content/[0.07]"
                  aria-hidden="true"
                >
                  <span
                    className="block h-full rounded-full bg-accent"
                    style={{ width: `${Math.round(share * 100)}%` }}
                  />
                </span>
                <span className="mt-1 block text-xs tabular-nums text-muted">
                  {cycleLine(cycle, today, locale)}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
