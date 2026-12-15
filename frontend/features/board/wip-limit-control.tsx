'use client';

import { contracts, type IssueStatus } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { STATUS_NAMES } from '../../lib/status-names.ts';
import { countByStatus, SOLID_DISABLED } from './board-classes.ts';
import { limitState, readLimit, withLimit } from './wip-limits.ts';

/**
 * Each column's work-in-progress limit, counted against every card in it,
 * not just those a filter shows: the count its heading says, and the limit
 * with whether it is passed.
 */
export function useColumnLimits(
  wipLimits: Partial<Record<IssueStatus, number>> | undefined,
  cards: readonly { status: IssueStatus }[],
) {
  const limits = wipLimits ?? {};
  const all = countByStatus(cards);
  return {
    limits,
    /** With a limit, every card in the column; without, those shown. */
    count: (column: IssueStatus, shown: number) =>
      limits[column] === undefined ? shown : (all.get(column) ?? 0),
    of: (column: IssueStatus) => {
      const most = limits[column];
      if (most === undefined) return undefined;
      return { most, over: limitState(all.get(column) ?? 0, most) === 'over' };
    },
  };
}

/**
 * Limit, beside a column's name, for whoever may change the board: a small
 * box for how many cards the column should hold at most, empty for none.
 * Saved for the whole board, so everyone sees the same limit.
 */
export function WipLimitControl({
  workspaceId,
  projectId,
  status,
  limits,
}: {
  workspaceId: string;
  projectId: string;
  status: IssueStatus;
  limits: Partial<Record<IssueStatus, number>>;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const box = useRef<HTMLFormElement>(null);
  const save = useMutation({
    mutationFn: (limit: number | null) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { wipLimits: withLimit(limits, status, limit) },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      setOpen(false);
    },
  });
  const read = readLimit(typed);

  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (read === undefined || save.isPending) return;
    save.mutate(read);
  }

  return (
    <span className="relative hidden md:inline-flex">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          setTyped(limits[status] ? String(limits[status]) : '');
          setOpen((was) => !was);
        }}
        title="How many cards this column should hold at most"
        className="rounded px-1.5 py-0.5 text-[10px] text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        Limit
      </button>
      {open ? (
        <form
          ref={box}
          onSubmit={submit}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setOpen(false);
            }
          }}
          className="absolute right-0 top-full z-20 mt-1 w-48 space-y-2 rounded-xl border border-line bg-raised p-3 shadow-pop"
        >
          <label className="block text-xs text-muted">
            At most, in {STATUS_NAMES[status]}
            <input
              // biome-ignore lint/a11y/noAutofocus: Limit was chosen to type one; the caret belongs here
              autoFocus
              inputMode="numeric"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder="No limit"
              aria-invalid={read === undefined}
              className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
            />
          </label>
          {read === undefined ? (
            <p className="text-xs text-danger-soft">A whole number of cards, from 1.</p>
          ) : null}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => save.mutate(null)}
              disabled={save.isPending || limits[status] === undefined}
              className="text-xs text-muted hover:text-content disabled:opacity-50"
            >
              No limit
            </button>
            <button
              type="submit"
              disabled={save.isPending || read === undefined}
              className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
            >
              {save.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
          {save.isError ? (
            <p role="alert" className="text-xs text-danger-soft">
              {(save.error as Error).message}
            </p>
          ) : null}
        </form>
      ) : null}
    </span>
  );
}
