'use client';

import { DotsThreeIcon } from '@phosphor-icons/react';
import type { IssueStatus } from '@robis/shared';
import { type ReactNode, useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import { paletteDot, statusDot } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { actionsIn, type MenuAction } from '../../lib/proxy-actions.ts';
import { statusLabel } from '../../lib/status-names.ts';

/**
 * The options button waits for the pointer on the column or for focus in
 * it, where there is a pointer to hover with; on a touch screen it always
 * shows, and it stays while its menu is open.
 */
const OPTIONS =
  'flex size-6 items-center justify-center rounded-md text-faint transition-[color,background-color,opacity] duration-[var(--micro)] hover:bg-surface hover:text-content focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:bg-surface aria-expanded:text-content aria-expanded:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/column:opacity-100 [@media(hover:hover)]:group-focus-within/column:opacity-100';

/**
 * A board column's name: its status dot, the name in the board's own ink,
 * and its count. With a work-in-progress limit the count reads as count/limit,
 * amber once past it, and says so aloud. One of the board's own statuses
 * has its own name and colour.
 */
export function ColumnHeading({
  status,
  own,
  count,
  limit,
}: {
  status: IssueStatus;
  /** One of the board's own statuses: its name and colour. */
  own?: { name: string; colour: string } | null;
  count: number;
  limit?: { most: number; over: boolean };
}) {
  const { t, locale } = useT();
  const name = own?.name ?? statusLabel(status, locale);
  return (
    <h2
      title={name}
      className="flex min-w-0 items-center gap-2 whitespace-nowrap text-sm font-medium text-content"
    >
      {/* Decorative: the name beside it already says which status this is. */}
      <span
        className={`size-2 shrink-0 rounded-full ${own ? paletteDot(own.colour) : statusDot(status)}`}
        aria-hidden="true"
      />
      <span className="truncate">{name}</span>
      <span
        className={`shrink-0 text-xs font-normal tabular-nums ${
          limit?.over ? 'rounded bg-amber-400/15 px-1 font-medium text-amber-200' : 'text-faint'
        }`}
      >
        {count}
        {limit ? `/${limit.most}` : null}
        {limit?.over ? (
          <span className="sr-only">{t('board.overLimit', { limit: limit.most })}</span>
        ) : null}
      </span>
    </h2>
  );
}

/**
 * One small button for a column's rarer settings (its limit, folding it),
 * opening them as a menu. The controls themselves wait unseen beside it,
 * out of the tab order and hidden from screen readers, and the menu presses
 * them, as More does in a row of actions (OverflowBar). From a wide screen
 * up only: a phone shows a column at a time, so has none to fold.
 */
export function ColumnOptions({
  status,
  ownName,
  children,
}: {
  status: IssueStatus;
  /** One of the board's own statuses' name. */
  ownName?: string | null;
  children: ReactNode;
}) {
  const { t, locale } = useT();
  const name = ownName ?? statusLabel(status, locale);
  const kept = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const [actions, setActions] = useState<readonly MenuAction[]>([]);

  const open = () => {
    const controls = kept.current;
    const opener = button.current;
    if (!controls || !opener) return;
    // The options button takes focus first, so what an action opens hands it back here.
    setActions(actionsIn([controls], () => opener.focus()));
    const box = opener.getBoundingClientRect();
    setAt({ x: box.right, y: box.bottom + 4, align: 'end' });
  };

  const onClose = (how: MenuClose) => {
    setAt(null);
    if (how === 'dismissed') button.current?.focus();
  };

  return (
    <span className="relative hidden shrink-0 md:inline-flex">
      <button
        ref={button}
        type="button"
        data-column-options
        aria-label={t('board.columnOptions', { name })}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        title={t('board.columnOptionsTitle')}
        onClick={() => (at ? setAt(null) : open())}
        className={OPTIONS}
      >
        <DotsThreeIcon size={16} weight="bold" aria-hidden="true" />
      </button>
      <span
        ref={kept}
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 flex whitespace-nowrap opacity-0"
      >
        {children}
      </span>
      <ActionMenu
        at={at}
        actions={actions}
        label={t('board.columnMenu', { name })}
        onClose={onClose}
        opener={button}
      />
    </span>
  );
}
