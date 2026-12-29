'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

const recordKey = (workspaceId: string) => ['public-record', workspaceId] as const;

/**
 * An owner's switch (O6): whether the organization's adopted motions,
 * approved minutes and decisions are on a public page. Says what goes on
 * it and what never does before anyone turns it on, and while on links to
 * the page. Off ends the address at once.
 */
export function PublicRecordPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const record = useQuery({
    queryKey: recordKey(workspaceId),
    queryFn: () => call(contracts['publicRecord.get'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['publicRecord.set'], { params: { workspaceId }, body: { enabled } }),
    onSuccess: (answer) => queryClient.setQueryData(recordKey(workspaceId), answer),
  });
  const path = record.data?.path ?? null;

  return (
    <section
      aria-labelledby="public-record-policy"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="public-record-policy" className="text-sm font-medium text-content">
            {t('publicRecord.title')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {path ? t('publicRecord.on') : t('publicRecord.off')}
          </p>
        </div>
        <Switch
          checked={path !== null}
          onChange={(next) => set.mutate(next)}
          disabled={!record.data || set.isPending}
          labelledBy="public-record-policy"
        />
      </div>
      <div className="mt-3 max-w-prose space-y-2 text-sm text-muted">
        <p>{t('publicRecord.what')}</p>
        <p>{t('publicRecord.shown')}</p>
        <p>{t('publicRecord.never')}</p>
      </div>
      {path ? (
        <a
          href={path}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-flex min-h-6 items-center rounded text-sm font-medium text-content underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          {t('publicRecord.open')}
        </a>
      ) : null}
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : t('people.notChanged')}
          </p>
        ) : null}
        {record.isError ? (
          <p className="mt-3 text-sm text-danger-soft">{t('publicRecord.notLoaded')}</p>
        ) : null}
      </div>
    </section>
  );
}
