'use client';

import { branchName, type IssuePriority, type IssueStatus } from '@robis/shared';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import { priorityLabel, statusLabel } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import type { MenuAction } from '../../lib/proxy-actions.ts';
import { cardChoices, type MenuCard } from './card-choices.ts';

/**
 * A card's menu on a right click or Shift-F10, at the pointer or beside
 * the focused card: open it here or in a new tab, take it, copy its link,
 * move it to another column or give it another priority, as the held-card
 * menu does on a phone (a touch hold stays that menu's). Shift with the
 * click keeps the browser's own menu.
 */
export function CardContextMenu({
  workspaceId,
  strip,
  cards,
  columns,
  me,
  onOpen,
  onMove,
  onPriority,
  onTake,
  canEdit,
}: {
  workspaceId: string;
  /** May move cards and change them; otherwise only opening and copying. */
  canEdit: boolean;
  /** The board's columns, listened on. */
  strip: RefObject<HTMLElement | null>;
  cards: readonly MenuCard[];
  columns: readonly IssueStatus[];
  me: string | null;
  onOpen: (id: string) => void;
  onMove: (id: string, status: IssueStatus) => void;
  onPriority: (id: string, priority: IssuePriority) => void;
  onTake: ((card: { id: string; assigneeId: string | null }) => void) | null;
}) {
  const [open, setOpen] = useState<{ at: MenuPoint; id: string; card: HTMLElement } | null>(null);
  const { t, locale } = useT();
  const names = {
    status: (status: IssueStatus) => statusLabel(status, locale),
    priority: (priority: IssuePriority) => priorityLabel(priority, locale),
  };
  useOpeners(strip, (id, at, card) => setOpen({ id, at, card }));

  const card = open ? cards.find((c) => c.id === open.id) : undefined;
  // The name Shift-Y copies, when the board knows the card's key and title.
  const branch = card?.key && card.title ? branchName(card.key, card.title) : null;
  const actions: MenuAction[] = card
    ? cardChoices(
        card,
        columns,
        onTake ? me : null,
        names,
        {
          open: () => onOpen(card.id),
          openNewTab: () => window.open(issueHref(workspaceId, card.id), '_blank', 'noopener'),
          copyLink: () =>
            navigator.clipboard
              ? navigator.clipboard.writeText(
                  new URL(issueHref(workspaceId, card.id), window.location.origin).href,
                )
              : Promise.reject(new Error('No clipboard here')),
          ...(branch
            ? {
                copyBranch: () =>
                  navigator.clipboard
                    ? navigator.clipboard.writeText(branch)
                    : Promise.reject(new Error('No clipboard here')),
              }
            : {}),
          move: (status) => onMove(card.id, status),
          priority: (priority) => onPriority(card.id, priority),
          take: () => onTake?.(card),
        },
        canEdit,
        locale,
      )
    : [];

  const onClose = (how: MenuClose) => {
    const was = open;
    setOpen(null);
    if (how === 'dismissed') was?.card.focus({ preventScroll: true });
  };

  return (
    <ActionMenu
      at={open && card ? open.at : null}
      actions={actions}
      label={t('card.actions')}
      onClose={onClose}
    />
  );
}

/** A right click with a mouse or pen, and Shift-F10 or the menu key on a focused card. */
function useOpeners(
  strip: RefObject<HTMLElement | null>,
  show: (id: string, at: MenuPoint, card: HTMLElement) => void,
) {
  const latest = useRef(show);
  latest.current = show;
  useEffect(() => {
    const root = strip.current;
    if (!root) return;
    // A finger's hold is the held-card menu's; only a mouse or pen opens this one.
    let lastPointer = 'mouse';
    const onPointerDown = (event: PointerEvent) => {
      lastPointer = event.pointerType;
    };
    const cardOf = (target: EventTarget | null) =>
      target instanceof Element ? target.closest<HTMLElement>('[data-card]') : null;
    const onContextMenu = (event: MouseEvent) => {
      const card = cardOf(event.target);
      if (!card?.dataset.card || event.shiftKey || lastPointer === 'touch') return;
      event.preventDefault();
      latest.current(card.dataset.card, { x: event.clientX, y: event.clientY }, card);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      const card = cardOf(event.target);
      if (!card?.dataset.card) return;
      event.preventDefault();
      const box = card.getBoundingClientRect();
      latest.current(card.dataset.card, { x: box.left + 12, y: box.top + 12 }, card);
    };
    root.addEventListener('pointerdown', onPointerDown, true);
    root.addEventListener('contextmenu', onContextMenu);
    root.addEventListener('keydown', onKeyDown);
    return () => {
      root.removeEventListener('pointerdown', onPointerDown, true);
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('keydown', onKeyDown);
    };
  }, [strip]);
}
