'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useId } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { acceptanceTile, healthKey, queueTile, readingTile, type Tile } from './health-model.ts';

/** The timings are written a minute at a time, so asking more often shows nothing new. */
const REFRESH_MS = 60_000;

/**
 * Health (Phase 6) for workspace admins: a month of this workspace's hint
 * answers and, for the people who run the server, its job queue as it is
 * now and a day of sync lag and live-update timings. All from instruments the
 * services keep as they work; below the minimum sample, counts in words.
 */
export function HealthSection({
  workspaceId,
  action,
  className = 'mt-10',
}: {
  workspaceId: string;
  /** Beside the heading, such as Add to dashboard. */
  action?: ReactNode;
  className?: string;
}) {
  const { t, locale } = useT();
  const headingId = useId();
  const health = useQuery({
    queryKey: healthKey(workspaceId),
    queryFn: () => call(contracts['insights.health'], { params: { workspaceId } }),
    refetchInterval: REFRESH_MS,
  });

  return (
    <section aria-labelledby={headingId} className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id={headingId} className="text-sm font-semibold text-content">
          {t('insights.health.heading')}
        </h2>
        <div className="flex items-center gap-3">
          <p className="text-xs text-faint">{t('insights.health.source')}</p>
          {action}
        </div>
      </div>
      {health.isPending ? (
        <div
          role="status"
          aria-busy="true"
          aria-label={t('insights.health.reading')}
          className="mt-3 h-40 animate-pulse rounded-xl border border-line/60 bg-raised/70 motion-reduce:animate-none"
        />
      ) : !health.data ? (
        <p role="alert" className="mt-3 text-sm text-muted">
          {t('insights.health.failed')}
        </p>
      ) : (
        <>
          {health.data.server ? (
            <ul className="mt-3 grid gap-2.5 sm:grid-cols-3">
              <HealthTile
                label={t('insights.health.queue')}
                tile={queueTile(health.data.server.queue, locale)}
              />
              <HealthTile
                label={t('insights.health.syncLag')}
                tile={readingTile(health.data.server.syncLag, health.data, locale)}
              />
              <HealthTile
                label={t('insights.health.live')}
                tile={readingTile(health.data.server.fanOut, health.data, locale)}
              />
            </ul>
          ) : null}
          <ul className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
            <HealthTile
              label={t('insights.health.duplicate')}
              tile={acceptanceTile(
                health.data.suggestions.duplicate,
                health.data.suggestions.days,
                health.data.minSample,
                locale,
              )}
            />
            <HealthTile
              label={t('insights.health.priority')}
              tile={acceptanceTile(
                health.data.suggestions.priority,
                health.data.suggestions.days,
                health.data.minSample,
                locale,
              )}
            />
          </ul>
          <p className="mt-3 max-w-[65ch] text-xs leading-relaxed text-faint">
            {health.data.server
              ? t('insights.health.noteServer')
              : t('insights.health.noteWorkspace')}
          </p>
        </>
      )}
    </section>
  );
}

function HealthTile({ label, tile }: { label: string; tile: Tile }) {
  return (
    <li className="rounded-xl border border-line/70 bg-raised p-4 shadow-card">
      <p className="text-xs text-faint">{label}</p>
      {tile.figure ? (
        <p className="mt-0.5 text-lg font-semibold tracking-tight tabular-nums text-content">
          {tile.figure}
        </p>
      ) : null}
      <p className="mt-1 text-pretty text-xs leading-relaxed text-muted">{tile.line}</p>
    </li>
  );
}
