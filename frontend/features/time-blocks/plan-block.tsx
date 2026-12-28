'use client';

import type { BlockSpan } from '@robis/shared';
import { type DragEvent, type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';
import { ActionMenu, type MenuPoint } from '../../components/action-menu.tsx';
import { formatClock } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MenuAction } from '../../lib/proxy-actions.ts';
import { type Nudge, nudged, placeInWindow, resizedSpan } from './plan-model.ts';
import { type PlanBlock, spanOfBlock } from './use-plan.ts';

/**
 * One block on a day: the issue's key and title and its times. Drag it to
 * move it, to another day too; drag its lower edge to make it longer or
 * shorter. From the keyboard, the arrow keys move it a quarter hour, with
 * Shift they change its length, and Delete removes it. Pressing it opens
 * its menu: start a timer, change its time, open the issue, remove it.
 */

/** What a block carries while it is dragged to a new time. */
const BLOCK_DRAG_TYPE = 'application/x-robis-plan-block';

export type BlockDrag = { kind: 'block'; blockId: string; minutes: number; heldMs: number };

const KEYS: Record<string, { plain: Nudge; shift: Nudge }> = {
  ArrowUp: { plain: 'earlier', shift: 'shorter' },
  ArrowDown: { plain: 'later', shift: 'longer' },
};

export type BlockActions = {
  onChange: (blockId: string, span: BlockSpan) => void;
  onRemove: (blockId: string) => void;
  onEdit: (block: PlanBlock) => void;
  onOpen: (block: PlanBlock) => void;
  /** Null when no timer may start: one is running, or time is not theirs to log. */
  onStartTimer: ((block: PlanBlock) => void) | null;
  onDragBlock: (drag: BlockDrag | null) => void;
};

export function PlanBlockCard({
  block,
  win,
  columnBox,
  actions,
}: {
  block: PlanBlock;
  /** The hours the column shows, as instants. */
  win: BlockSpan;
  /** The column's box, to read a resize against. */
  columnBox: () => DOMRect | null;
  actions: BlockActions;
}) {
  const { t } = useT();
  const span = spanOfBlock(block);
  const [liveEnd, setLiveEnd] = useState<number | null>(null);
  const [menuAt, setMenuAt] = useState<MenuPoint | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shown = liveEnd === null ? span : { ...span, end: liveEnd };
  const at = placeInWindow(shown, win);
  if (!at) return null;
  const quarterHours = (shown.end - shown.start) / (15 * 60_000);
  const timeWords = t('myPlan.blockTimes', {
    start: formatClock(new Date(shown.start)),
    end: formatClock(new Date(shown.end)),
  });

  const fractionAt = (clientY: number) => {
    const box = columnBox();
    return box ? (clientY - box.top) / box.height : 0;
  };

  const resize = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      event.currentTarget.setPointerCapture(event.pointerId);
      setLiveEnd(span.end);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (liveEnd === null) return;
      setLiveEnd(resizedSpan(span, win, fractionAt(event.clientY)).end);
    },
    onPointerUp: () => {
      if (liveEnd !== null && liveEnd !== span.end) {
        actions.onChange(block.id, { start: span.start, end: liveEnd });
      }
      setLiveEnd(null);
    },
    onPointerCancel: () => setLiveEnd(null),
  };

  const startDrag = (event: DragEvent<HTMLDivElement>) => {
    // A resize under way is not a move.
    if (liveEnd !== null) {
      event.preventDefault();
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    const visible = { start: Math.max(span.start, win.start), end: Math.min(span.end, win.end) };
    const held =
      visible.start -
      span.start +
      ((event.clientY - box.top) / box.height) * (visible.end - visible.start);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(BLOCK_DRAG_TYPE, block.id);
    event.dataTransfer.setData('text/plain', `${block.issueKey} ${block.issueTitle}`);
    actions.onDragBlock({
      kind: 'block',
      blockId: block.id,
      minutes: (span.end - span.start) / 60_000,
      heldMs: Math.max(0, held),
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      actions.onRemove(block.id);
      return;
    }
    const keys = KEYS[event.key];
    if (!keys) return;
    event.preventDefault();
    const next = nudged(span, event.shiftKey ? keys.shift : keys.plain, win);
    if (next) actions.onChange(block.id, next);
  };

  const menu: MenuAction[] = [
    ...(actions.onStartTimer
      ? [{ label: t('myPlan.startTimer'), run: () => actions.onStartTimer?.(block) }]
      : []),
    { label: t('myPlan.changeTime'), run: () => actions.onEdit(block) },
    { label: t('myPlan.openIssue'), run: () => actions.onOpen(block) },
    { label: t('myPlan.remove'), danger: true, run: () => actions.onRemove(block.id) },
  ];

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dragging is the mouse's way; the button inside moves it from the keyboard
    <div
      data-plan-block
      draggable={liveEnd === null}
      onDragStart={startDrag}
      onDragEnd={() => actions.onDragBlock(null)}
      className="absolute inset-x-1 z-10 overflow-hidden rounded-lg border border-accent/50 bg-accent/15 text-content shadow-card motion-safe:transition-[top,height] motion-safe:duration-150"
      style={{ top: `${at.top * 100}%`, height: `${at.height * 100}%` }}
      title={`${block.issueKey} ${block.issueTitle}, ${timeWords}`}
    >
      <button
        ref={opener}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuAt !== null}
        aria-label={`${block.issueKey} ${block.issueTitle}, ${timeWords}`}
        aria-keyshortcuts="ArrowUp ArrowDown Shift+ArrowUp Shift+ArrowDown Delete"
        onKeyDown={onKeyDown}
        onClick={(event) => {
          if (menuAt) {
            setMenuAt(null);
            return;
          }
          const box = event.currentTarget.getBoundingClientRect();
          setMenuAt({ x: box.left, y: Math.min(box.bottom, box.top + 40) + 4 });
        }}
        className="flex h-full w-full cursor-grab flex-col items-start px-1.5 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent active:cursor-grabbing"
      >
        <span className="flex w-full min-w-0 items-baseline gap-1 text-[0.6875rem] leading-tight">
          <span className="shrink-0 font-mono text-muted">{block.issueKey}</span>
          {quarterHours < 3 ? <span className="truncate">{block.issueTitle}</span> : null}
        </span>
        {quarterHours >= 3 ? (
          <span className="line-clamp-2 text-xs leading-snug">{block.issueTitle}</span>
        ) : null}
        {quarterHours >= 4 ? (
          <span
            className="mt-auto text-[0.625rem] tabular-nums text-muted"
            suppressHydrationWarning
          >
            {timeWords}
          </span>
        ) : null}
      </button>
      {/* The edge a pointer resizes by; Shift and the arrows do it from the keyboard. */}
      <div
        aria-hidden="true"
        {...resize}
        className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none [@media(pointer:coarse)]:h-4"
      >
        <span className="mx-auto mt-0.5 block h-0.5 w-6 rounded-full bg-accent/60" />
      </div>
      <ActionMenu
        at={menuAt}
        opener={opener}
        label={`${block.issueKey} ${block.issueTitle}`}
        actions={menu}
        onClose={() => setMenuAt(null)}
      />
    </div>
  );
}
