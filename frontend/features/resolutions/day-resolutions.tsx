'use client';

import { ScrollIcon } from '@phosphor-icons/react';
import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatUntil } from '../../lib/time.ts';

/** The key realtime `resolutions.changed` reads again, in whichever workspace it came from. */
const MY_RESOLUTIONS_KEY = ['my-resolutions'] as const;
/** An answer elsewhere, or a closing time passing, moves this: a few minutes at most. */
const MY_RESOLUTIONS_STALE_MS = 5 * 60_000;

/**
 * Written resolutions waiting on your seat, on Your day: open ones, in
 * every workspace, that a seat you hold has not answered. Each row opens
 * the resolution, where answering takes it off here. Nothing at all when
 * none wait.
 */
export function DayResolutions({ now }: { now: Date | null }) {
  const { t } = useT();
  const mine = useQuery({
    queryKey: MY_RESOLUTIONS_KEY,
    queryFn: () => call(contracts['resolutions.mine']),
    staleTime: MY_RESOLUTIONS_STALE_MS,
    enabled: now !== null,
  });
  const waiting = mine.data?.resolutions ?? [];
  if (!now || waiting.length === 0) return null;
  return (
    <section aria-label={t('resolutions.day.heading')} className="mb-4">
      <ul className="space-y-1.5">
        {waiting.map((one) => (
          <li
            key={`${one.id}:${one.seatId}`}
            className="relative flex items-start gap-2.5 rounded-lg bg-content/[0.03] px-3 py-2 transition-colors hover:bg-content/[0.07]"
          >
            <ScrollIcon aria-hidden="true" size={16} className="mt-0.5 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <Link
                href={`/workspaces/${one.workspaceId}/seats/resolutions#resolution-${one.id}`}
                className="block min-h-6 truncate rounded text-sm leading-6 text-content after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-accent/60"
              >
                {t('resolutions.day.title', { seat: one.seatName, excerpt: one.excerpt })}
              </Link>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {t('resolutions.day.when', {
                  when: formatUntil(one.closesAt, now.getTime()),
                  workspace: one.workspaceName,
                })}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
