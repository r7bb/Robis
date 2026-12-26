'use client';

import { AUTO_CLOSE_DAYS, type AutoCloseDays, contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

const FIELD =
  'rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50';

/** The select's value for off. */
const NEVER = 'never';

/**
 * The board's auto-close, for whoever may change the board: after how many
 * days an issue left in To do with no changes and no comments is cancelled
 * by Robis, or never. Saved for the whole board as soon as it is chosen;
 * the panel says what is left alone and that a closed issue moves back
 * like any other.
 */
export function AutoClosePanel({
  workspaceId,
  projectId,
  afterDays,
  olderToo,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it: null for never; undefined while that loads. */
  afterDays: number | null | undefined;
  /** Whether it takes issues already untouched that long, not only from when it was turned on. */
  olderToo: boolean;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const fieldId = useId();
  const queryClient = useQueryClient();
  const { t } = useT();
  const save = useMutation({
    mutationFn: (autoCloseAfterDays: AutoCloseDays | null) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { autoCloseAfterDays },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  const older = useMutation({
    mutationFn: (autoCloseOlderToo: boolean) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { autoCloseOlderToo },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  if (!allowed || afterDays === undefined) return null;

  // What was asked for while it saves, then what the board says.
  const shown = save.isPending ? save.variables : afterDays;
  const takesOlder = older.isPending ? older.variables : olderToo;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('autoClose.button')}
      </button>
      {open ? (
        <ToolDialog title={t('autoClose.button')} onClose={() => setOpen(false)}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-content">
            <label htmlFor={fieldId}>{t('autoClose.label')}</label>
            <select
              id={fieldId}
              data-auto-close
              value={shown === null ? NEVER : String(shown)}
              disabled={save.isPending}
              onChange={(event) =>
                save.mutate(
                  event.target.value === NEVER
                    ? null
                    : (Number(event.target.value) as AutoCloseDays),
                )
              }
              aria-describedby={`${fieldId}-explain`}
              className={FIELD}
            >
              <option value={NEVER}>{t('autoClose.never')}</option>
              {AUTO_CLOSE_DAYS.map((days) => (
                <option key={days} value={days}>
                  {t('autoClose.after', { days })}
                </option>
              ))}
            </select>
          </div>
          {shown !== null ? (
            <label className="flex items-start gap-2 text-sm text-content">
              <input
                type="checkbox"
                data-auto-close-older
                checked={takesOlder}
                disabled={older.isPending || save.isPending}
                onChange={(event) => older.mutate(event.target.checked)}
                className="mt-0.5 accent-accent"
              />
              <span>
                {t('autoClose.olderToo')}
                <span className="block text-xs text-faint">
                  {takesOlder ? t('autoClose.olderTooOn') : t('autoClose.olderTooOff')}
                </span>
              </span>
            </label>
          ) : null}
          <p id={`${fieldId}-explain`} className="text-xs text-faint">
            {t('autoClose.explain')}
          </p>
          <p aria-live="polite" className="text-xs text-faint">
            {(save.isSuccess && !save.isPending) || (older.isSuccess && !older.isPending)
              ? t('autoClose.saved')
              : ''}
          </p>
          {save.isError || older.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {((save.error ?? older.error) as Error).message}
            </p>
          ) : null}
        </ToolDialog>
      ) : null}
    </>
  );
}
