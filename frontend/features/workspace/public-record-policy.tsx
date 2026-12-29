'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

const recordKey = (workspaceId: string) => ['public-record', workspaceId] as const;

/**
 * An owner's switch (O6): whether the organization's adopted motions,
 * approved minutes and decisions are on a public page. Says what goes on
 * it and what never does before anyone turns it on, and while on links to
 * the page. Turning it on is confirmed first, after saying how many of
 * each would be public at once and that minutes are shown word for word,
 * people's display names included. Off ends the address at once.
 */
export function PublicRecordPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const record = useQuery({
    queryKey: recordKey(workspaceId),
    queryFn: () => call(contracts['publicRecord.get'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['publicRecord.set'], { params: { workspaceId }, body: { enabled } }),
    onSuccess: (answer) => {
      setConfirming(false);
      queryClient.setQueryData(recordKey(workspaceId), answer);
    },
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
          onChange={(next) => (next ? setConfirming(true) : set.mutate(false))}
          disabled={!record.data || set.isPending || confirming}
          labelledBy="public-record-policy"
        />
      </div>
      <div className="mt-3 max-w-prose space-y-2 text-sm text-muted">
        <p>{t('publicRecord.what')}</p>
        <p>{t('publicRecord.shown')}</p>
        <p>{t('publicRecord.never')}</p>
      </div>
      {confirming && !path ? (
        <ConfirmPublic
          workspaceId={workspaceId}
          pending={set.isPending}
          onConfirm={() => set.mutate(true)}
          onCancel={() => setConfirming(false)}
        />
      ) : null}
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

/**
 * The step before the page goes up: how many of each it would list now,
 * read the way the page reads them, and what that means for the people
 * named in minutes. Nothing changes until the owner confirms.
 */
function ConfirmPublic({
  workspaceId,
  pending,
  onConfirm,
  onCancel,
}: {
  workspaceId: string;
  pending: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const preview = useQuery({
    queryKey: ['public-record-preview', workspaceId],
    queryFn: () => call(contracts['publicRecord.preview'], { params: { workspaceId } }),
    staleTime: 0,
  });
  return (
    <div
      role="group"
      aria-labelledby="public-record-confirm"
      className="mt-4 rounded-lg border border-line bg-surface p-4"
    >
      <h3 id="public-record-confirm" className="text-sm font-medium text-content">
        {t('publicRecord.confirmTitle')}
      </h3>
      {preview.data ? (
        <ul className="mt-2 space-y-1 text-sm text-content">
          <li>{t('publicRecord.countMotions', { count: preview.data.motions })}</li>
          <li>{t('publicRecord.countMinutes', { count: preview.data.minutes })}</li>
          <li>{t('publicRecord.countDecisions', { count: preview.data.decisions })}</li>
        </ul>
      ) : preview.isError ? (
        <p className="mt-2 text-sm text-danger-soft">{t('publicRecord.countsNotLoaded')}</p>
      ) : (
        <p className="mt-2 text-sm text-muted">{t('publicRecord.counting')}</p>
      )}
      <p className="mt-3 max-w-prose text-sm text-muted">{t('publicRecord.confirmNames')}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" onClick={onConfirm} disabled={!preview.data || pending}>
          {t('publicRecord.confirm')}
        </Button>
        <Button onClick={onCancel} disabled={pending}>
          {t('publicRecord.cancel')}
        </Button>
      </div>
    </div>
  );
}
