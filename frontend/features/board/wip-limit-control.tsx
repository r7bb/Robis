'use client';

import { contracts, type IssueStatus } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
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

/** The limit box's width, in pixels (w-48), to line its right edge up with the column's. */
const FORM_WIDTH = 192;
/** Its gap under the column's header, in pixels. */
const FORM_GAP = 4;

type Place = { left: number; top: number };

/**
 * Set limit, for whoever may change the board: a small box for how many
 * cards the column should hold at most, empty for none. Saved for the
 * whole board, so everyone sees the same limit.
 *
 * Its button waits unseen in the column's options (ColumnOptions), which
 * press it; the box opens under the column's header, drawn at the end of
 * the page so the hidden button around it does not hide it too. Closing it
 * gives focus back to the options button.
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
  const { t, locale } = useT();
  const name = statusLabel(status, locale);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [place, setPlace] = useState<Place | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLFormElement>(null);
  const close = () => {
    setOpen(false);
    optionsOf(trigger.current)?.focus();
  };
  const save = useMutation({
    mutationFn: (limit: number | null) =>
      call(contracts['projects.update'], {
        params: { workspaceId, projectId },
        body: { wipLimits: withLimit(limits, status, limit) },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['projects', workspaceId] });
      close();
    },
  });
  const read = readLimit(typed);

  useLayoutEffect(() => {
    if (!open) return;
    // Kept under the header as the board scrolls or the window changes.
    const follow = () => setPlace(placeUnder(trigger.current));
    follow();
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open]);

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
    <span className="hidden md:inline-flex">
      <button
        ref={trigger}
        type="button"
        tabIndex={-1}
        aria-expanded={open}
        data-menu-label={t('board.setLimit')}
        onClick={() => {
          setTyped(limits[status] ? String(limits[status]) : '');
          setOpen((was) => !was);
        }}
        className="rounded px-1.5 py-0.5 text-[0.625rem] text-faint"
      >
        {t('board.limit')}
      </button>
      {open && place
        ? createPortal(
            <form
              ref={box}
              onSubmit={submit}
              aria-label={t('board.limitFor', { name })}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  close();
                }
              }}
              style={place}
              className="pop-in fixed z-50 w-48 space-y-2 rounded-xl border border-line bg-raised p-3 shadow-pop"
            >
              <label className="block text-xs text-muted">
                {t('board.atMost', { name })}
                <input
                  // biome-ignore lint/a11y/noAutofocus: Set limit was chosen to type one; the caret belongs here
                  autoFocus
                  inputMode="numeric"
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  placeholder={t('board.noLimit')}
                  aria-invalid={read === undefined}
                  className="mt-1 w-full rounded-md border border-line bg-surface px-2 py-1 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:text-sm"
                />
              </label>
              {read === undefined ? (
                <p className="text-xs text-danger-soft">{t('board.limitWhole')}</p>
              ) : null}
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => save.mutate(null)}
                  disabled={save.isPending || limits[status] === undefined}
                  className="text-xs text-muted hover:text-content disabled:opacity-50"
                >
                  {t('board.noLimit')}
                </button>
                <button
                  type="submit"
                  disabled={save.isPending || read === undefined}
                  className={`rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-accent-contrast hover:bg-accent-hover ${SOLID_DISABLED}`}
                >
                  {t(save.isPending ? 'board.saving' : 'board.save')}
                </button>
              </div>
              {save.isError ? (
                <p role="alert" className="text-xs text-danger-soft">
                  {(save.error as Error).message}
                </p>
              ) : null}
            </form>,
            document.body,
          )
        : null}
    </span>
  );
}

/** The column header a control sits in. */
function headOf(control: HTMLElement | null): HTMLElement | null {
  return control?.closest<HTMLElement>('[data-column-head]') ?? null;
}

/** The column's options button, where focus goes back to. */
function optionsOf(control: HTMLElement | null): HTMLElement | null {
  return headOf(control)?.querySelector<HTMLElement>('[data-column-options]') ?? null;
}

/** Under the column's header, its right edge on the header's, and never off the window's left. */
function placeUnder(control: HTMLElement | null): Place | null {
  const head = headOf(control);
  if (!head) return null;
  const box = head.getBoundingClientRect();
  return { left: Math.max(FORM_GAP, box.right - FORM_WIDTH), top: box.bottom + FORM_GAP };
}
