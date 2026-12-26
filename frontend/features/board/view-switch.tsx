'use client';

import {
  ChartBarHorizontalIcon,
  KanbanIcon,
  TableIcon,
  TreeStructureIcon,
} from '@phosphor-icons/react';
import { BOARD_VIEWS } from '@robis/shared';
import { type KeyboardEvent, useRef } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { segmentedStyle } from '../../lib/segmented.ts';
import { type BoardView, viewName } from './board-view.ts';

/** The element the switch's tabs control: the board, the table, the timeline or the graph. */
export const VIEW_PANEL_ID = 'board-view-panel';

const ICONS = {
  board: KanbanIcon,
  table: TableIcon,
  timeline: ChartBarHorizontalIcon,
  graph: TreeStructureIcon,
} as const;

/**
 * Board, Table, Timeline or Graph: one choice of four, its pill sliding to the
 * one picked. On a phone each is its icon, the name read aloud; wider, the
 * name is written beside it. Arrow keys move between them, as tabs do.
 */
export function ViewSwitch({
  view,
  onChange,
}: {
  view: BoardView;
  onChange: (next: BoardView) => void;
}) {
  const buttons = useRef(new Map<BoardView, HTMLButtonElement>());
  const { t, locale } = useT();

  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = BOARD_VIEWS.indexOf(view);
    const next = BOARD_VIEWS[(at + step + BOARD_VIEWS.length) % BOARD_VIEWS.length] as BoardView;
    onChange(next);
    buttons.current.get(next)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={t('board.showAs')}
      onKeyDown={keys}
      // A recessed track with the chosen view lifted out of it (docs/DESIGN.md).
      className="segmented grid shrink-0 grid-cols-4 gap-1 rounded-lg border border-line/70 bg-surface p-1"
      style={segmentedStyle(BOARD_VIEWS.length, BOARD_VIEWS.indexOf(view), {
        radius: '6px',
        pill: 'raised',
      })}
    >
      {BOARD_VIEWS.map((id) => {
        const Icon = ICONS[id];
        const chosen = view === id;
        return (
          <button
            key={id}
            ref={(element) => {
              if (element) buttons.current.set(id, element);
              else buttons.current.delete(id);
            }}
            type="button"
            role="tab"
            aria-selected={chosen}
            aria-controls={VIEW_PANEL_ID}
            tabIndex={chosen ? 0 : -1}
            title={viewName(id, locale)}
            onClick={() => onChange(id)}
            className={`inline-flex h-9 min-w-11 items-center justify-center gap-1.5 rounded-md px-2 text-xs transition-colors duration-[var(--micro)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:h-7 md:px-2.5 ${
              chosen ? 'font-medium text-content' : 'text-muted hover:text-content'
            }`}
          >
            <Icon size={16} weight={chosen ? 'fill' : 'regular'} aria-hidden="true" />
            <span className="sr-only md:not-sr-only">{viewName(id, locale)}</span>
          </button>
        );
      })}
    </div>
  );
}
