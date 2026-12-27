'use client';

import { contracts, PROJECT_DESCRIPTION_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { descriptionChange, isSaveKey } from './board-description.ts';

/**
 * Add or edit what a board is for: an action in the board's More menu, for
 * whoever may change the board. The words show in the name's hint
 * (board-header.tsx); this opens the box under the name to write them.
 */
export function EditDescription({
  allowed,
  described,
  onEdit,
}: {
  allowed: boolean;
  /** Whether the board has words already: Edit them, or Add some. */
  described: boolean;
  onEdit: () => void;
}) {
  const { t } = useT();
  if (!allowed) return null;
  return (
    <button type="button" onClick={onEdit} className={TOOL_BUTTON}>
      {t(described ? 'board.editDescription' : 'board.addDescription')}
    </button>
  );
}

/**
 * What a board is for, written in a box on a line of its own under its
 * name: saved, cleared, or let go of with Escape.
 */
export function DescriptionForm({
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
      // A line of its own under the board's name.
      className="mt-2 max-w-[65ch]"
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
