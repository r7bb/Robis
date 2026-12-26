'use client';

import { contracts, ESTIMATE_SCALES, type EstimateScale, estimateScaleOf } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/**
 * How the board estimates, for whoever may change the board: in time,
 * points or sizes. Saved for the whole board as soon as it is chosen; the
 * panel says that switching keeps every estimate already given, how sizes
 * add up, and that the views counted in hours use time alone.
 */
export function EstimateScalePanel({
  workspaceId,
  projectId,
  scale,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  scale: string | undefined;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const fieldId = useId();
  const queryClient = useQueryClient();
  const { t } = useT();
  const save = useMutation({
    mutationFn: (estimateScale: EstimateScale) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { estimateScale },
      }),
    // The list carries the scale, which the board's cards, rows and sums follow.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  if (!allowed || scale === undefined) return null;

  // What was asked for while it saves, then what the board says.
  const shown = save.isPending ? save.variables : estimateScaleOf(scale);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('estimateScale.button')}
      </button>
      {open ? (
        <ToolDialog title={t('estimateScale.button')} onClose={() => setOpen(false)}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-content">
            <label htmlFor={fieldId}>{t('estimateScale.label')}</label>
            <select
              id={fieldId}
              data-estimate-scale
              value={shown}
              disabled={save.isPending}
              onChange={(event) => save.mutate(estimateScaleOf(event.target.value))}
              aria-describedby={`${fieldId}-explain`}
              className={FIELD}
            >
              {ESTIMATE_SCALES.map((option) => (
                <option key={option} value={option}>
                  {t(`estimateScale.${option}`)}
                </option>
              ))}
            </select>
          </div>
          <p id={`${fieldId}-explain`} className="text-xs text-faint">
            {t('estimateScale.explain')}
          </p>
          <p aria-live="polite" className="text-xs text-faint">
            {save.isSuccess && !save.isPending ? t('estimateScale.saved') : ''}
          </p>
          {save.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {(save.error as Error).message}
            </p>
          ) : null}
        </ToolDialog>
      ) : null}
    </>
  );
}
