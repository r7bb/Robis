'use client';

import { contracts, PROJECT_DESCRIPTION_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { LinkedText } from '../../components/linked-text.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { descriptionChange, isSaveKey } from './board-description.ts';

const LINK_BUTTON =
  'rounded-sm text-xs text-faint underline-offset-4 transition-colors hover:text-muted hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * What a board is for, in one quiet line beside its name, so someone new
 * to it knows what belongs here; the whole of it shows on hover. Whoever
 * may change the board can add it, edit it, or clear it, in a box on a
 * line of its own; everyone else reads it, or sees nothing when there is none.
 */
export function BoardAbout({
  workspaceId,
  projectId,
  description,
  canEdit,
}: {
  workspaceId: string;
  projectId: string;
  description: string | null | undefined;
  canEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { t } = useT();
  if (editing) {
    return (
      <DescriptionForm
        workspaceId={workspaceId}
        projectId={projectId}
        description={description}
        onDone={() => setEditing(false)}
      />
    );
  }
  if (!description) {
    return canEdit ? (
      <button type="button" onClick={() => setEditing(true)} className={`shrink-0 ${LINK_BUTTON}`}>
        {t('board.addDescription')}
      </button>
    ) : null;
  }
  return (
    <div className="flex min-w-0 max-w-[65ch] flex-1 basis-40 items-baseline gap-2">
      <p title={description} className="min-w-0 truncate text-sm text-faint">
        <LinkedText text={description} />
      </p>
      {canEdit ? (
        <button
          type="button"
          onClick={() => setEditing(true)}
          className={`shrink-0 ${LINK_BUTTON}`}
        >
          {t('board.edit')}
        </button>
      ) : null}
    </div>
  );
}

function DescriptionForm({
  workspaceId,
  projectId,
  description,
  onDone,
}: {
  workspaceId: string;
  projectId: string;
  description: string | null | undefined;
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [typed, setTyped] = useState(description ?? '');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  const save = useMutation({
    mutationFn: (next: string | null) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { description: next },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      onDone();
    },
  });
  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (save.isPending) return;
    const next = descriptionChange(description, typed);
    if (next === undefined) onDone();
    else save.mutate(next);
  }
  return (
    <form
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
        if (isSaveKey(event)) submit();
      }}
      aria-label={t('board.describe')}
      // A line of its own under the board's name, however the row around it wraps.
      className="order-last mt-2 max-w-[65ch] basis-full"
    >
      <label htmlFor="board-description" className="sr-only">
        {t('board.describeLabel')}
      </label>
      <textarea
        id="board-description"
        ref={box}
        rows={2}
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
        maxLength={PROJECT_DESCRIPTION_MAX}
        placeholder={t('board.describePlaceholder')}
        className="w-full resize-y rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <div className="mt-2 flex items-center gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] disabled:opacity-50"
        >
          {t(save.isPending ? 'board.saving' : 'board.save')}
        </button>
        <button type="button" onClick={onDone} className="text-sm text-muted hover:text-content">
          {t('board.cancel')}
        </button>
      </div>
      {save.error ? (
        <p role="alert" className="mt-2 text-sm text-danger-soft">
          {save.error instanceof ApiError ? save.error.message : t('board.notSaved')}
        </p>
      ) : null}
    </form>
  );
}
