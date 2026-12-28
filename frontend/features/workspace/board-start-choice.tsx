'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  BOARD_STARTS,
  type BoardStart,
  boardStartLabel,
  boardStartLine,
  savedStart,
  savedTemplateId,
} from '../../lib/new-board.ts';
import { useMyId } from '../../lib/use-people.ts';

const PILL =
  'cursor-pointer rounded-full border border-line px-2 py-1 text-[0.6875rem] text-muted transition-colors hover:text-content has-[:checked]:border-accent-soft has-[:checked]:bg-accent/15 has-[:checked]:text-content has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft';

/**
 * How a new board begins: empty, a built-in template's starter issues, or
 * a board the workspace saved as a template. Native radios, so arrow keys
 * move between them; the one chosen says what it brings, and a saved one can
 * be removed by whoever saved it or an admin.
 */
export function BoardStartChoice({
  workspaceId,
  role,
  value,
  onChange,
  disabled,
}: {
  workspaceId: string;
  role: Role | undefined;
  value: BoardStart;
  onChange: (start: BoardStart) => void;
  disabled: boolean;
}) {
  const queryClient = useQueryClient();
  const me = useMyId();
  const { t, locale } = useT();
  // Asked twice: a removed template cannot be had back.
  const [confirming, setConfirming] = useState<string | null>(null);
  const saved = useQuery({
    queryKey: ['board-templates', workspaceId],
    queryFn: () => call(contracts['boardTemplates.list'], { params: { workspaceId } }),
    staleTime: 60_000,
  });
  const templates = saved.data?.templates ?? [];
  const chosenId = savedTemplateId(value);
  const chosen = templates.find((t) => t.id === chosenId) ?? null;
  const remove = useMutation({
    mutationFn: (templateId: string) =>
      call(contracts['boardTemplates.remove'], { params: { workspaceId, templateId } }),
    onSuccess: () => {
      setConfirming(null);
      onChange('blank');
      return queryClient.invalidateQueries({ queryKey: ['board-templates', workspaceId] });
    },
  });
  const mayRemove =
    chosen !== null &&
    (chosen.createdBy === me || (role !== undefined && can(role, 'project:delete')));

  return (
    <fieldset disabled={disabled} className="space-y-1 px-0.5 disabled:opacity-60">
      <legend className="sr-only">{t('firstRun.startWith')}</legend>
      <div className="flex flex-wrap gap-1">
        {BOARD_STARTS.map((start) => (
          <label key={start} className={PILL}>
            <input
              type="radio"
              name="board-start"
              value={start}
              checked={value === start}
              onChange={() => onChange(start)}
              className="sr-only"
            />
            {boardStartLabel(start, locale)}
          </label>
        ))}
        {templates.map((template) => (
          <label key={template.id} className={PILL}>
            <input
              type="radio"
              name="board-start"
              value={savedStart(template.id)}
              checked={value === savedStart(template.id)}
              onChange={() => onChange(savedStart(template.id))}
              className="sr-only"
            />
            {template.name}
          </label>
        ))}
      </div>
      <p className="px-1 text-[0.6875rem] text-faint">
        {boardStartLine(value, chosen, locale)}
        {mayRemove && chosen ? (
          <button
            type="button"
            onClick={() =>
              confirming === chosen.id ? remove.mutate(chosen.id) : setConfirming(chosen.id)
            }
            disabled={remove.isPending}
            className="ml-1.5 text-faint underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {confirming === chosen.id ? t('newBoard.removeForGood') : t('newBoard.removeTemplate')}
          </button>
        ) : null}
      </p>
      {remove.isError ? (
        <p role="alert" className="px-1 text-[0.6875rem] text-danger-soft">
          {(remove.error as Error).message}
        </p>
      ) : null}
    </fieldset>
  );
}
