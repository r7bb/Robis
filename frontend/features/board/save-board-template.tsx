'use client';

import { BOARD_TEMPLATE_ISSUES_MAX, contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useDropdown } from '../../lib/use-dropdown.ts';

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
  const { open, setOpen, box } = useDropdown();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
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
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          // Each time it opens, it starts from the board's own name.
          if (!open) setName(boardName);
          setOpen((was) => !was);
          save.reset();
        }}
        className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
      >
        Save as template
      </button>
      {open ? (
        <section
          aria-label="Save as template"
          className="pop-in absolute right-0 top-full z-20 mt-1 w-[min(22rem,calc(100vw-2rem))] space-y-2 rounded-lg border border-line bg-raised p-3 shadow-xl"
        >
          {save.isSuccess ? (
            <p role="status" className="text-xs text-muted">
              Saved as {save.data.template.name}, with {save.data.template.issueCount}{' '}
              {save.data.template.issueCount === 1 ? 'issue' : 'issues'}. New board offers it now.
            </p>
          ) : (
            <form onSubmit={submit} className="space-y-2">
              <p className="text-xs text-faint">
                Its open issues (up to {BOARD_TEMPLATE_ISSUES_MAX}) and whether it uses triage, for
                new boards to start from. This board stays as it is.
              </p>
              <label className="block space-y-1 text-xs text-muted">
                <span>Name</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  maxLength={60}
                  className={FIELD}
                />
              </label>
              <label className="block space-y-1 text-xs text-muted">
                <span>What it is for (optional)</span>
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
                className="rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
              >
                {save.isPending ? 'Saving…' : 'Save template'}
              </button>
            </form>
          )}
        </section>
      ) : null}
    </div>
  );
}
