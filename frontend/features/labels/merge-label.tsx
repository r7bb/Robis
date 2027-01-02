'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { mergeSentence } from '../../lib/label-title.ts';

type Label = ResponseOf<(typeof contracts)['labels.list']>['labels'][number];

/**
 * Merge a label into another that means the same: pick which, read what
 * will happen to its issues, then confirm. Two steps, as a delete is, since
 * the label does not come back.
 */
export function MergePanel({
  workspaceId,
  label,
  others,
  onDone,
}: {
  workspaceId: string;
  label: Label;
  /** The workspace's other labels, any of which it may merge into. */
  others: readonly Label[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const [into, setInto] = useState('');
  const target = others.find((other) => other.id === into);
  const { t, locale } = useT();
  const merge = useMutation({
    mutationFn: () =>
      call(contracts['labels.merge'], {
        params: { workspaceId, labelId: label.id },
        body: { into },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['labels', workspaceId] });
      onDone();
    },
  });

  return (
    <div className="mt-2 w-full space-y-2 rounded-lg border border-line/60 bg-surface p-3">
      <label className="flex flex-wrap items-center gap-2 text-sm text-muted">
        {t('labels.mergeInto', { name: label.name })}
        <select
          value={into}
          onChange={(event) => setInto(event.target.value)}
          className="rounded-md border border-line bg-surface px-2 py-1 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <option value="">{t('labels.chooseLabel')}</option>
          {others.map((other) => (
            <option key={other.id} value={other.id}>
              {other.name}
            </option>
          ))}
        </select>
      </label>
      {target ? (
        <p className="text-xs text-muted">
          {mergeSentence(label.name, target.name, label.issues, locale, label.rules)}
        </p>
      ) : null}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={!target || merge.isPending}
          onClick={() => merge.mutate()}
        >
          {merge.isPending ? t('labels.merging') : t('labels.merge')}
        </Button>
        <Button size="sm" variant="ghost" onClick={onDone}>
          {t('labels.cancel')}
        </Button>
        {merge.error ? <InlineError>{(merge.error as Error).message}</InlineError> : null}
      </div>
    </div>
  );
}
