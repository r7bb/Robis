'use client';

import { contracts, typesInOrder } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { TypeIcon } from './type-icon.tsx';
import { useBoardTypeIds, useIssueTypes } from './use-issue-types.ts';

/**
 * Which of the workspace's issue types the board uses, for whoever may
 * change the board: every type until some are ticked. Saved as each is
 * ticked; issues already on the board keep the type they have.
 */
export function BoardTypesPanel({
  workspaceId,
  projectId,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  /** Whether this person may change the board's settings. */
  allowed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useT();
  if (!allowed) return null;
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('types.boardButton')}
      </button>
      {open ? (
        <ToolDialog title={t('types.boardButton')} onClose={() => setOpen(false)}>
          <BoardTypes workspaceId={workspaceId} projectId={projectId} />
        </ToolDialog>
      ) : null}
    </>
  );
}

function BoardTypes({ workspaceId, projectId }: { workspaceId: string; projectId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { types, query } = useIssueTypes(workspaceId);
  const kept = useBoardTypeIds(workspaceId, projectId);
  const save = useMutation({
    mutationFn: (typeIds: string[]) =>
      call(contracts['issueTypes.forBoard'], {
        params: { workspaceId, projectId },
        body: { typeIds },
      }),
    // The boards' list carries which types each uses.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] }),
  });
  const chosen = save.isPending ? (save.variables ?? kept) : kept;
  const inUse = typesInOrder(types.filter((type) => !type.archived));
  const typesHref = `/workspaces/${workspaceId}/types`;
  if (query.isSuccess && inUse.length === 0) {
    return (
      <p className="text-sm text-muted">
        {t('types.boardNone')}{' '}
        <Link href={typesHref} className="text-content underline underline-offset-2">
          {t('types.manage')}
        </Link>
      </p>
    );
  }
  const toggle = (typeId: string, on: boolean) => {
    const rest = chosen.filter((id) => id !== typeId);
    save.mutate(on ? [...rest, typeId] : rest);
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-faint">{t('types.boardExplain')}</p>
      <fieldset className="space-y-1">
        <legend className="sr-only">{t('types.boardButton')}</legend>
        {inUse.map((type) => (
          <label
            key={type.id}
            className="flex min-h-11 items-center gap-2 text-sm text-content sm:min-h-8"
          >
            <input
              type="checkbox"
              checked={chosen.includes(type.id)}
              disabled={save.isPending}
              onChange={(event) => toggle(type.id, event.target.checked)}
              className="accent-accent"
            />
            <TypeIcon type={type} />
            {type.name}
          </label>
        ))}
      </fieldset>
      <p aria-live="polite" className="text-xs text-faint">
        {chosen.length === 0 ? t('types.boardAll') : t('types.boardSome')}
      </p>
      {save.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {(save.error as Error).message}
        </p>
      ) : null}
      <Link href={typesHref} className="text-xs text-muted underline underline-offset-2">
        {t('types.manage')}
      </Link>
    </div>
  );
}
