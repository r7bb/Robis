'use client';

import { contracts, EXPORT_KEEP_DAYS, EXPORT_LINK_MINUTES, type ExportKind } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { fileSize } from '../../lib/file-size.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Export the workspace (C6), or make a yearbook of it (X4), for admins:
 * ask, wait while a job builds the zip, then download it once. The
 * download button makes a fresh link that works once, for a few minutes,
 * so nothing lasting is ever on the page.
 */

/** How often the list is read again while an export is being built. */
const BUILDING_POLL_MS = 3_000;

const STATUS_TEXT = {
  pending: 'exports.status.pending',
  ready: 'exports.status.ready',
  failed: 'exports.status.failed',
  downloaded: 'exports.status.downloaded',
  expired: 'exports.status.expired',
} as const;

const KIND_TEXT = { data: 'exports.kind.data', yearbook: 'exports.kind.yearbook' } as const;

const when = (iso: string) => formatDateTime(iso);

export function ExportsPanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const key = ['exports', workspaceId];
  const list = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['exports.list'], { params: { workspaceId } }),
    refetchInterval: (query) =>
      query.state.data?.exports.some((e) => e.status === 'pending') ? BUILDING_POLL_MS : false,
  });
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const ask = useMutation({
    mutationFn: (kind: ExportKind) =>
      call(contracts[kind === 'yearbook' ? 'exports.yearbook' : 'exports.create'], {
        params: { workspaceId },
      }),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: (exportId: string) =>
      call(contracts['exports.link'], { params: { workspaceId, exportId } }),
    onSuccess: ({ url }) => {
      window.location.assign(url);
      // The link is spent as the download starts; show it as downloaded.
      setTimeout(refresh, BUILDING_POLL_MS);
    },
  });

  const rows = list.data?.exports ?? [];
  const building = rows.some((e) => e.status === 'pending');
  const error = ask.error ?? download.error;

  return (
    <section id="exports" aria-labelledby="exports-heading" className="scroll-mt-6">
      <h2 id="exports-heading" className="text-sm font-medium text-faint">
        {t('exports.title')}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-muted">
        {t('exports.lead', { days: EXPORT_KEEP_DAYS, minutes: EXPORT_LINK_MINUTES })}
      </p>
      <Button
        variant="secondary"
        className="mt-3"
        disabled={building || ask.isPending}
        onClick={() => ask.mutate('data')}
      >
        {building ? t('exports.building') : t('exports.start')}
      </Button>
      <h3 id="yearbook-heading" className="mt-6 text-sm font-medium text-content">
        {t('exports.yearbookTitle')}
      </h3>
      <p className="mt-1 max-w-prose text-sm text-muted">{t('exports.yearbookLead')}</p>
      <Button
        variant="secondary"
        className="mt-3"
        disabled={building || ask.isPending}
        onClick={() => ask.mutate('yearbook')}
      >
        {building ? t('exports.building') : t('exports.yearbookStart')}
      </Button>
      {error ? (
        <div className="mt-2">
          <InlineError>
            {error instanceof ApiError ? error.message : t('exports.failed')}
          </InlineError>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-raised">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm"
            >
              <span className="text-content">
                {t(KIND_TEXT[row.kind])} · {when(row.createdAt)}{' '}
                <span className="ml-1 text-xs text-faint">
                  {t(STATUS_TEXT[row.status])}
                  {row.bytes !== null ? ` · ${fileSize(row.bytes)}` : ''}
                  {row.error ? ` · ${row.error}` : ''}
                </span>
              </span>
              {row.status === 'ready' ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={download.isPending}
                  onClick={() => download.mutate(row.id)}
                >
                  {t('exports.download')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
