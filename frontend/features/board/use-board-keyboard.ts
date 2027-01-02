'use client';

import type { IssuePriority, IssueStatus, Role } from '@robis/shared';
import { useEffect, useRef } from 'react';
import { stepCard, stepFromPeek } from '../../lib/board-keys.ts';
import { useBoardShortcuts } from './use-board-shortcuts.ts';

/**
 * What the board's single keys do (C2), on the cards as they are drawn.
 * Cards are found by `data-card` and focused as a whole (`tabIndex=-1`), so
 * Tab from a focused card goes on into its own buttons.
 */

type Card = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  position: string | null;
  pending: boolean;
  assigneeId: string | null;
  priority: IssuePriority;
};
type Part = 'card' | 'move';

const card = (id: string, part: Part = 'card') => {
  const el = document.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`);
  return part === 'move' ? el?.querySelector<HTMLElement>('[data-move]') : el;
};

/** The card holding focus, or the one a control inside it belongs to. */
function focusedCard(): string | null {
  return document.activeElement?.closest('[data-card]')?.getAttribute('data-card') ?? null;
}

function focus(el: HTMLElement | null | undefined) {
  el?.focus();
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/**
 * Focus a filter field, unfolding the filters first where a narrow screen
 * keeps them behind their button (board-filters.tsx): a folded field is not
 * drawn, so focusing it would do nothing.
 */
function focusField(selector: string) {
  const field = document.querySelector<HTMLElement>(selector);
  const toggle = document.querySelector<HTMLElement>('[data-filters-toggle]');
  if (
    field &&
    field.getClientRects().length === 0 &&
    toggle?.getAttribute('aria-expanded') === 'false'
  ) {
    toggle.click();
    // The panel is drawn on React's next render, not within the click: focus after it.
    requestAnimationFrame(() => focus(document.querySelector<HTMLElement>(selector)));
    return;
  }
  focus(field);
}

/** A dialog is up (the shortcut help, the palette, a confirmation). */
function dialogOpen(): boolean {
  return document.querySelector('dialog[open], [aria-modal="true"]') !== null;
}

/** How long a card that changed column is followed with focus. */
const REFOCUS_MS = 2_000;

export function useBoardKeyboard({
  role,
  columns,
  cards,
  compose,
  setStatus,
  setPriority,
  lift,
  select,
  assignToMe,
  copyLink,
  copyBranch,
  openPalette,
  openHelp,
  selecting,
  stopSelecting,
  peek,
}: {
  role: Role | undefined;
  /** Card ids by column, as shown. */
  columns: readonly (readonly string[])[];
  cards: readonly Card[];
  compose: () => void;
  setStatus: (id: string, status: IssueStatus) => void;
  /** P, then a number, on a card. */
  setPriority: (id: string, priority: IssuePriority) => void;
  lift: (card: Card) => void;
  select: (id: string) => void;
  /** I on a card: it goes to you, or you come off it; null until it is known who you are. */
  assignToMe: ((card: Card) => void) | null;
  /** Y on a card: its link goes to the clipboard. */
  copyLink: (card: Card) => void;
  /** Shift-Y on a card: its branch name goes to the clipboard. */
  copyBranch: (card: Card) => void;
  openPalette: (() => void) | null;
  openHelp: () => void;
  selecting: boolean;
  stopSelecting: () => void;
  /** The issue peeked over the board, and how to show another there. */
  peek?: { peeked: string | null; open: (id: string) => void };
}) {
  // A card that moves column is drawn anew, and focus falls to the page;
  // this puts it back on the card (or its Move button) once it is drawn.
  const refocus = useRef<{ id: string; part: Part; until: number } | null>(null);
  const keepFocusOn = (id: string, part: Part = 'card') => {
    refocus.current = { id, part, until: Date.now() + REFOCUS_MS };
  };
  useEffect(() => {
    const wanted = refocus.current;
    if (!wanted) return;
    // Past its moment, or a dialog opened since (the shortcut help, the
    // palette): focus then belongs to the dialog and to wherever it hands it
    // back on closing, never to a card moved before it opened.
    if (Date.now() > wanted.until || dialogOpen()) {
      refocus.current = null;
      return;
    }
    const active = document.activeElement;
    if (active && active !== document.body) return;
    const el = card(wanted.id, wanted.part);
    if (el) {
      focus(el);
      refocus.current = null;
    }
  });

  const onCard = (run: (c: Card) => void) => () => {
    const id = focusedCard();
    const found = id ? cards.find((c) => c.id === id) : undefined;
    if (found) run(found);
  };
  const step = (to: 'next' | 'previous' | 'left' | 'right') => () => {
    // In the peek, the next issue is shown there, the peek kept open; its card
    // comes into view on the board behind.
    if (peek?.peeked && document.activeElement?.closest('[data-peek]')) {
      const id = stepFromPeek(columns, peek.peeked, to);
      if (!id) return;
      peek.open(id);
      card(id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const id = stepCard(columns, focusedCard(), to);
    if (id) focus(card(id));
  };

  useBoardShortcuts(role, {
    compose,
    next: step('next'),
    previous: step('previous'),
    left: step('left'),
    right: step('right'),
    status: ({ status }) =>
      onCard((c) => {
        if (!status || c.status === status) return;
        keepFocusOn(c.id);
        setStatus(c.id, status);
      })(),
    priority: ({ priority }) =>
      onCard((c) => {
        if (!priority || c.priority === priority || c.pending) return;
        setPriority(c.id, priority);
      })(),
    lift: onCard((c) => {
      focus(card(c.id, 'move'));
      lift(c);
    }),
    select: onCard((c) => {
      if (!c.pending) select(c.id);
    }),
    'assign-me': assignToMe
      ? onCard((c) => {
          if (!c.pending) assignToMe(c);
        })
      : undefined,
    'copy-link': onCard(copyLink),
    'copy-branch': onCard(copyBranch),
    // Its own button, so deleting is confirmed exactly as by pointer.
    delete: onCard((c) =>
      card(c.id)?.querySelector<HTMLElement>('button[data-delete-kind="issue"]')?.click(),
    ),
    filter: () => focusField('[data-shortcut="filter"]'),
    views: () =>
      focusField(
        document.querySelector('[data-shortcut="views"]')
          ? '[data-shortcut="views"]'
          : '[data-shortcut="filter"]',
      ),
    palette: openPalette ?? undefined,
    help: openHelp,
    escape: selecting ? stopSelecting : undefined,
  });

  return { keepFocusOn };
}
