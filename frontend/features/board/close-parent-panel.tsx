'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

/**
 * The board's rule for sub-issues, for whoever may change the board: close
 * a parent once every one of its sub-issues is done or cancelled, at least
 * one done. Saved for the whole board, so everyone's parents follow it; a
 * sub-issue reopened never reopens its parent, and the panel says so.
 */
export function CloseParentPanel({
  workspaceId,
  projectId,
  on,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  on: boolean | undefined;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const explainId = useId();
  const queryClient = useQueryClient();
  const { t } = useT();
  const flip = useMutation({
    mutationFn: (closeParentWhenDone: boolean) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { closeParentWhenDone },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  if (!allowed || on === undefined) return null;

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('closeParent.button')}
      </button>
      {open ? (
        <ToolDialog title={t('closeParent.button')} onClose={() => setOpen(false)}>
          <label className="flex min-h-9 items-start gap-2 text-sm text-content">
            <input
              type="checkbox"
              data-close-parent
              // What was asked for while it saves, then what the board says.
              checked={flip.isPending ? flip.variables : on}
              disabled={flip.isPending}
              onChange={(event) => flip.mutate(event.target.checked)}
              aria-describedby={explainId}
              className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
            />
            {t('closeParent.label')}
          </label>
          <p id={explainId} className="text-xs text-faint">
            {t('closeParent.explain')}
          </p>
          {flip.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {(flip.error as Error).message}
            </p>
          ) : null}
        </ToolDialog>
      ) : null}
    </>
  );
}
