import type { KeyboardEvent, MouseEvent } from 'react';

type Card = { id: string; key: string; status: string; pending?: boolean };
type Peek = { open: (id: string) => void };
type Drag<C> = {
  /** The card lifted by keyboard, and the column (by key) it is over now. */
  lifted: { id: string; column: string } | null;
  onKeyDown: (event: KeyboardEvent, card: C) => void;
};
type KeepFocus = (id: string, part?: 'card' | 'move') => void;

/** What a board card does with a click or a key: peek at it, or move it by keyboard. */
export function cardEvents<C extends Card>(
  peek: Peek,
  drag: Drag<C>,
  keepFocusOn: KeepFocus,
  /** The column a card is in, by key: its status, unless the board has statuses of its own. */
  columnOf: (card: C) => string = (card) => card.status,
) {
  return {
    /** Enter on a focused card (not on a control inside it) peeks at it. */
    openOnEnter(event: KeyboardEvent<HTMLElement>, card: C) {
      if (event.key !== 'Enter' || event.target !== event.currentTarget) return;
      if (card.pending) return;
      event.preventDefault();
      peek.open(card.id);
    },
    /** The Move button's keys; dropped into another column, the card is drawn anew and focus follows it. */
    moveByKey(event: KeyboardEvent, card: C) {
      const lifted = drag.lifted;
      const dropping = event.key === ' ' || event.key === 'Enter';
      if (dropping && lifted?.id === card.id && lifted.column !== columnOf(card)) {
        keepFocusOn(card.id, 'move');
      }
      drag.onKeyDown(event, card);
    },
    /** A plain click on a card's title peeks; with a modifier or another button, the link opens. */
    peekOnPlainClick(event: MouseEvent, id: string) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
      event.preventDefault();
      peek.open(id);
    },
  };
}
