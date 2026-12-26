'use client';

import { BOARD_TEMPLATE_ISSUES_MAX, contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { SOLID_DISABLED, TOOL_BUTTON } from './board-classes.ts';
import { ToolDialog } from './tool-dialog.tsx';

const FIELD =
  'w-full rounded-md border border-line bg-surface px-2 py-1 text-xs text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

/**
 * Save this board as a template: its open issues (title, description,
 * priority, labels) and whether it uses triage, offered under New board
 * from then on. A snapshot; the board itself is not changed.
 */
export function SaveBoardTemplate({
  workspaceId,
  projectId,
  boardName,
  allowed,
}: {
  workspaceId: string;
  projectId: string;
  boardName: string;
  /** Whether this person may make boards, and so save one as a template. */
  allowed: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { t, plural } = useT();
  const save = useMutation({
    mutationFn: () =>
      call(contracts['boardTemplates.save'], {
        params: { workspaceId, projectId },
        body: {
          name: name.trim() || boardName,
          ...(description.trim() ? { description: description.trim() } : {}),
        },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['board-templates', workspaceId] }),
  });
  if (!allowed) return null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!save.isPending) save.mutate();
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          // Each time it opens, it starts from the board's own name.
          setName(boardName);
          setOpen(true);
          save.reset();
        }}
        className={TOOL_BUTTON}
      >
        {t('templates.saveAs')}
      </button>
      {open ? (
        <ToolDialog title={t('templates.saveAs')} onClose={() => setOpen(false)}>
          {save.isSuccess ? (
            <p role="status" className="text-xs text-muted">
              {plural('templates.board.saved', save.data.template.issueCount, {
                name: save.data.template.name,
              })}
            </p>
          ) : (
            <form onSubmit={submit} className="space-y-2">
              <p className="text-xs text-faint">
                {t('templates.board.intro', { max: BOARD_TEMPLATE_ISSUES_MAX })}
              </p>
              <label className="block space-y-1 text-xs text-muted">
                <span>{t('templates.board.name')}</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  className={FIELD}
                />
              </label>
              <label className="block space-y-1 text-xs text-muted">
                <span>{t('templates.board.what')}</span>
                <input
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={200}
                  className={FIELD}
                />
              </label>
              {save.isError ? (
                <p role="alert" className="text-xs text-danger-soft">
                  {(save.error as Error).message}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={save.isPending}
                className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${SOLID_DISABLED}`}
              >
                {save.isPending ? t('templates.board.saving') : t('templates.board.save')}
              </button>
            </form>
          )}
        </ToolDialog>
      ) : null}
    </>
  );
}
