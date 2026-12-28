'use client';

import { contracts } from '@robis/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { type AuditEvent, call } from '../../lib/api.ts';
import { describeEvent } from '../../lib/audit-events.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { saveFile } from '../../lib/save-file.ts';
import { ago } from '../../lib/time.ts';
import { ChainStatus } from './chain-status.tsx';

/**
 * The full audit trail, for administrators: who did what, filterable,
 * with the chain's status above it and an export of the whole thing.
 */

const PAGE_SIZE = 50;
/** The largest page the API serves, so an export takes as few requests as it can. */
const EXPORT_PAGE_SIZE = 500;

const ENTITY_TYPES = [
  'workspace',
  'member',
  'project',
  'issue',
  'comment',
  'document',
  'channel',
  'message',
  'meeting',
] as const;

type Filters = { actorId: string; entityType: string };

/** Where an export of the trail stands, said beside its button. */
type ExportState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'done'; count: number }
  | { kind: 'failed'; reason: string };

function query(filters: Filters, cursor: { after?: number; before?: number }, limit: number) {
  return {
    limit,
    ...cursor,
    ...(filters.actorId ? { actorId: filters.actorId } : {}),
    ...(filters.entityType ? { entityType: filters.entityType } : {}),
  };
}

/**
 * An event's payload as fields to describe it with. The trail keeps what
 * older code wrote: anything but an object (raw text that could not be
 * read, say) has no fields to offer, rather than one per character.
 */
function recordedFields(payload: unknown): Record<string, unknown> {
  return typeof payload === 'object' && payload !== null && !Array.isArray(payload)
    ? (payload as Record<string, unknown>)
    : {};
}

/**
 * Walk the trail oldest first and hand it over as JSON lines, one event per
 * line: the format log pipelines ingest without a custom parser.
 */
async function exportTrail(workspaceId: string, filters: Filters) {
  const lines: string[] = [];
  let after = 0;

  for (;;) {
    const page = await call(contracts['audit.events'], {
      params: { workspaceId },
      query: query(filters, { after }, EXPORT_PAGE_SIZE),
    });
    // Display-only fields stay behind: the export carries what the trail
    // signs, and personal fields are left where an erasure can reach them.
    for (const { actorName: _name, personal: _personal, ...event } of page.events) {
      lines.push(JSON.stringify(event));
    }
    if (page.nextCursor === null) break;
    after = page.nextCursor;
  }

  saveFile(`robis-audit-${workspaceId}.jsonl`, `${lines.join('\n')}\n`, 'application/x-ndjson');

  return lines.length;
}

function EventRow({ event }: { event: AuditEvent }) {
  const { t, locale } = useT();
  return (
    <li className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 gap-y-0.5 px-4 py-3 text-sm sm:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
      <span className="font-mono text-xs tabular-nums text-faint">#{event.seq}</span>

      <span className="min-w-0">
        <span className="font-medium text-content">{event.actorName ?? t('security.someone')}</span>
        {event.actor.kind !== 'human' ? (
          <span className="ml-1.5 rounded bg-raised px-1 py-0.5 text-[0.625rem] text-faint">
            {t(`security.actor.${event.actor.kind}`)}
          </span>
        ) : null}{' '}
        <span className="text-muted">
          {describeEvent(
            event.type,
            {
              ...recordedFields(event.payload),
              ...(event.personal ?? {}),
            },
            locale,
          )}
        </span>
        <span className="mt-0.5 block font-mono text-[0.6875rem] text-faint">
          {event.type}
          {event.requestId ? (
            <span title={t('security.requestId')}> · {event.requestId}</span>
          ) : null}
        </span>
      </span>

      <time
        dateTime={event.occurredAt}
        title={formatDateTime(event.occurredAt)}
        className="col-start-2 text-xs text-faint sm:col-start-auto"
      >
        {ago(event.occurredAt)}
      </time>
    </li>
  );
}

export function SecurityView({ workspaceId }: { workspaceId: string }) {
  const [filters, setFilters] = useState<Filters>({ actorId: '', entityType: '' });
  const { t, plural } = useT();
  const [exporting, setExporting] = useState<ExportState>({ kind: 'idle' });

  // Everyone in the trail, former members included: their events are often
  // the ones being looked for.
  const actors = useQuery({
    queryKey: ['audit-actors', workspaceId],
    queryFn: () => call(contracts['audit.actors'], { params: { workspaceId } }),
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });

  const trail = useInfiniteQuery({
    queryKey: ['audit-events', workspaceId, filters],
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      call(contracts['audit.events'], {
        params: { workspaceId },
        query: query(filters, pageParam === null ? {} : { before: pageParam }, PAGE_SIZE),
      }),
    getNextPageParam: (last) => last.nextCursor,
    // Every page read is recorded in the trail, so a page is fetched when
    // someone asks for it, not again on every return to the tab.
    staleTime: Number.POSITIVE_INFINITY,
    refetchOnWindowFocus: false,
  });

  async function onExport() {
    setExporting({ kind: 'running' });
    try {
      const count = await exportTrail(workspaceId, filters);
      setExporting({ kind: 'done', count });
    } catch (error) {
      setExporting({ kind: 'failed', reason: (error as Error).message });
    }
  }

  const exportNote =
    exporting.kind === 'running'
      ? t('security.exporting')
      : exporting.kind === 'done'
        ? plural('security.exported', exporting.count, { count: String(exporting.count) })
        : exporting.kind === 'failed'
          ? t('security.exportFailed', { reason: exporting.reason })
          : null;

  /** Someone in the Who list: their @name, else a deleted account by the start of its id. */
  function actorOption(actor: { id: string; username: string | null; former: boolean }) {
    const name = actor.username
      ? `@${actor.username}`
      : t('security.deletedAccount', { id: actor.id.slice(0, 8) });
    return actor.former ? t('security.former', { name }) : name;
  }

  const events = trail.data?.pages.flatMap((page) => page.events) ?? [];
  const selectClass =
    'rounded-md border border-line bg-raised px-2 py-1.5 text-sm text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

  return (
    <div className="mt-6 space-y-6">
      <ChainStatus workspaceId={workspaceId} />

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs text-faint">
          {t('security.who')}
          <select
            className={selectClass}
            value={filters.actorId}
            onChange={(event) => setFilters({ ...filters, actorId: event.target.value })}
          >
            <option value="">{t('security.anyone')}</option>
            {(actors.data?.actors ?? []).map((actor) => (
              <option key={actor.id} value={actor.id}>
                {actorOption(actor)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs text-faint">
          {t('security.what')}
          <select
            className={selectClass}
            value={filters.entityType}
            onChange={(event) => setFilters({ ...filters, entityType: event.target.value })}
          >
            <option value="">{t('security.everything')}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {t(`security.entity.${type}`)}
              </option>
            ))}
          </select>
        </label>

        <div className="ml-auto flex items-center gap-3">
          {exportNote ? (
            <span aria-live="polite" className="text-xs text-faint">
              {exportNote}
            </span>
          ) : null}
          <Button size="sm" onClick={onExport} disabled={exporting.kind === 'running'}>
            {t('security.export')}
          </Button>
        </div>
      </div>

      {trail.isError ? <InlineError>{(trail.error as Error).message}</InlineError> : null}

      {events.length === 0 && trail.isSuccess ? (
        <p className="rounded-lg border border-line bg-raised px-4 py-6 text-center text-sm text-faint">
          {t('security.nothing')}
        </p>
      ) : null}

      <ul className="divide-y divide-line rounded-lg border border-line bg-surface empty:hidden">
        {events.map((event) => (
          <EventRow key={event.key} event={event} />
        ))}
      </ul>

      {trail.hasNextPage ? (
        <div className="flex justify-center">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => trail.fetchNextPage()}
            disabled={trail.isFetchingNextPage}
          >
            {trail.isFetchingNextPage ? t('security.loading') : t('security.older')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
