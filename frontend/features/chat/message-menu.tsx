'use client';

import { MESSAGE_REACTIONS, type MessageReaction } from '@robis/shared';
import { type RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';
import { ActionMenu, type MenuClose, type MenuPoint } from '../../components/action-menu.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { actionsIn, type MenuAction } from '../../lib/proxy-actions.ts';
import {
  MESSAGE_MENU_KEYS,
  markTipSeen,
  markTipShown,
  messageMenuTip,
  TIP_SEEN_EVENT,
  tipShows,
  tipStage,
} from '../../lib/tips.ts';
import { MESSAGE_REACTION_FACES } from './chat-place.ts';

/** What the menu needs of a message: which it is, and the reactions on it. */
type MenuMessage = {
  id: string;
  reactions?: readonly { reaction: MessageReaction; mine: boolean }[] | null;
};

/** How long a finger rests on a message before its menu opens. */
const HOLD_MS = 480;
/** How far a finger may drift and still be holding, in pixels; further is a scroll or a swipe. */
const DRIFT = 10;
/** How long after a hold its own long-press event may still arrive (Android). */
const HELD_FOR_MS = 800;
/** A short buzz as the menu opens under a finger, where the phone has one. */
const BUZZ_MS = 8;

type Open = {
  at: MenuPoint;
  messageId: string;
  actions: readonly MenuAction[];
  /** Where focus was, to go back to when the menu is let go. */
  back: HTMLElement | null;
};

/**
 * A message's actions on a right click, a long press or the keyboard's
 * menu key (Shift-F10), instead of a bar that appears under the pointer:
 * quick reactions first, then Reply, Edit, Remind me, Pin, Save, Mark
 * unread, Copy text, Copy link, Ask someone (or Mark answered, Resolve or
 * Reopen on an asked message), Make an issue and Delete, each only for
 * whoever may. Each presses the message's own control, so the menu never
 * does anything the message would not. A right click on a link, a
 * picture or text you have selected keeps the browser's own menu, as does
 * Shift with the click.
 */
export function MessageMenu({
  column,
  messages,
  onReact,
}: {
  /** The column of messages it listens on. */
  column: RefObject<HTMLElement | null>;
  /** A room's messages or a conversation's: what the reactions row needs of each. */
  messages: readonly MenuMessage[];
  /** Adds or takes off a reaction; none when the reader may not react, and the row is left out. */
  onReact?: (messageId: string, reaction: MessageReaction, on: boolean) => void;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const { t } = useT();
  const showing = useRef<Open | null>(null);
  showing.current = open;
  // Kept the same between renders, so the column's listeners are set once.
  const opened = useCallback((next: Open | null) => {
    // Found it: the tip has done its work.
    if (next) markTipSeen('message-menu');
    setOpen(next);
  }, []);
  useOpeners(column, opened);

  const onClose = (how: MenuClose) => {
    const was = showing.current;
    setOpen(null);
    if (how === 'dismissed') was?.back?.focus({ preventScroll: true });
  };

  const message = open ? messages.find((m) => m.id === open.messageId) : undefined;

  return (
    <ActionMenu
      at={open && message ? open.at : null}
      actions={open?.actions ?? []}
      label={t('chat.messageActions')}
      onClose={onClose}
      header={
        onReact && message ? (
          <QuickReactions
            message={message}
            onReact={(reaction, on) => onReact(message.id, reaction, on)}
            onDone={() => {
              setOpen(null);
              open?.back?.focus({ preventScroll: true });
            }}
          />
        ) : null
      }
    />
  );
}

/** How long the reminder stays after the first hover of a message. */
const REMINDER_MS = 6000;
/** Set once the full tip has shown on this page, so moving between rooms keeps it. */
let fullThisPage = false;
/** Set once the reminder has shown on this page: only the first hover of a message. */
let reminderThisPage = false;

/**
 * How to open a message's menu, said for the pointer in hand. In full on
 * the first visit, just above the message box (outside the scrolling list,
 * so it never moves where the conversation sits). On later visits only a
 * brief reminder, floating over the foot of the list without moving it,
 * the first time a mouse rests on a message, gone after a few seconds.
 * Gone for good once the menu is used or Got it is pressed. Shown only
 * after the page has loaded, so it never mismatches what the server drew.
 * Keyboard and screen reader users have the keys on the list itself
 * (`useMenuKeys`), whether or not this shows.
 */
export function MenuTip() {
  const [shown, setShown] = useState<{ text: string; how: 'full' | 'reminder' } | null>(null);
  const { t, locale } = useT();
  useEffect(() => {
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const text = messageMenuTip(touch, locale);
    const stored = tipStage('message-menu');
    // Once in full means this page load: moving between rooms keeps it until put away.
    const stage = stored !== 'seen' && fullThisPage ? 'fresh' : stored;
    const seen = () => setShown(null);
    window.addEventListener(TIP_SEEN_EVENT, seen);
    const stop = () => window.removeEventListener(TIP_SEEN_EVENT, seen);
    if (tipShows(stage, false) === 'full') {
      fullThisPage = true;
      markTipShown('message-menu');
      setShown({ text, how: 'full' });
      return stop;
    }
    if (reminderThisPage || tipShows(stage, true) !== 'reminder') return stop;
    let timer = 0;
    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (!(event.target instanceof Element) || !event.target.closest('[data-message-row]')) return;
      document.removeEventListener('pointerover', onOver);
      reminderThisPage = true;
      setShown({ text, how: 'reminder' });
      timer = window.setTimeout(() => setShown(null), REMINDER_MS);
    };
    document.addEventListener('pointerover', onOver);
    return () => {
      stop();
      document.removeEventListener('pointerover', onOver);
      window.clearTimeout(timer);
    };
  }, [locale]);
  if (!shown) return null;
  const gotIt = (
    <button
      type="button"
      onClick={() => markTipSeen('message-menu')}
      // A finger's height on a phone, without making the strip taller.
      className="-my-3.5 inline-flex min-h-11 shrink-0 items-center rounded px-1.5 text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:my-0 sm:min-h-0 sm:py-0.5"
    >
      {t('chat.gotIt')}
    </button>
  );
  if (shown.how === 'reminder') {
    return (
      // No height of its own: it floats over the foot of the list, so nothing moves.
      <div className="relative h-0">
        <p className="pop-in absolute inset-x-0 bottom-2 z-20 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 whitespace-nowrap rounded-full border border-line bg-raised py-1 pl-3 pr-1.5 text-[11px] text-muted shadow-pop">
          <span className="min-w-0 truncate" title={shown.text}>
            {shown.text}
          </span>
          {gotIt}
        </p>
      </div>
    );
  }
  return (
    // From the same left edge as the messages above it and the box below.
    // One short line: the words give way before the button does.
    <p className="flex items-center gap-2 whitespace-nowrap border-t border-line px-4 py-1 text-[11px] text-faint">
      <span className="min-w-0 truncate" title={shown.text}>
        {shown.text}
      </span>
      {gotIt}
    </p>
  );
}

/**
 * The keys that open a message's menu, on the list of messages itself: its
 * `aria-keyshortcuts`, and a description in words a screen reader reads
 * with it. Always there, so the menu is found by keyboard whether or not
 * the tip is on screen.
 */
export function useMenuKeys() {
  const id = useId();
  const { t } = useT();
  return {
    list: { 'aria-keyshortcuts': MESSAGE_MENU_KEYS, 'aria-describedby': id },
    note: (
      <p id={id} hidden>
        {t('chat.tip.pointer')}
      </p>
    ),
  };
}

/** Every reaction in one row, yours marked; one press adds it or takes it off. */
function QuickReactions({
  message,
  onReact,
  onDone,
}: {
  message: MenuMessage;
  onReact: (reaction: MessageReaction, on: boolean) => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const mine = new Set((message.reactions ?? []).filter((r) => r.mine).map((r) => r.reaction));
  return (
    <div className="mb-1 flex items-center gap-0.5 border-b border-line px-0.5 pb-1">
      {MESSAGE_REACTIONS.map((reaction) => {
        const face = MESSAGE_REACTION_FACES[reaction];
        const on = mine.has(reaction);
        const name = t(`chat.reaction.${reaction}`);
        return (
          <button
            key={reaction}
            type="button"
            role="menuitemcheckbox"
            aria-checked={on}
            aria-label={name}
            title={name}
            tabIndex={-1}
            onClick={() => {
              onReact(reaction, !on);
              onDone();
            }}
            className={`grid h-8 w-8 place-items-center rounded-lg text-lg motion-safe:transition-transform motion-safe:duration-150 hover:bg-surface focus:bg-surface focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:hover:scale-125 motion-safe:focus:scale-125 motion-safe:active:scale-95 ${
              on ? 'bg-accent/15 ring-1 ring-accent-soft/50' : ''
            }`}
          >
            <span aria-hidden="true">{face.glyph}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The message row an event happened in, if any. */
function rowOf(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-message-row]') : null;
}

/** Whether the browser's own menu suits a right click better: a link, a picture, selected text, or Shift held. */
function keepsBrowserMenu(event: MouseEvent, row: HTMLElement): boolean {
  if (event.shiftKey) return true;
  const target = event.target as Element;
  if (target.closest('a[href], img, input, textarea, [contenteditable="true"]')) return true;
  const selection = window.getSelection();
  return Boolean(selection?.toString().trim()) && Boolean(selection?.containsNode(row, true));
}

/** The menu's actions for a row, each pressing the row's own control. */
function menuFor(row: HTMLElement, at: MenuPoint): Open | null {
  const messageId = row.dataset.messageId;
  if (!messageId) return null;
  const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const roots = [...row.querySelectorAll('[data-message-actions]')];
  const actions = actionsIn(roots, (control) => {
    // A control that opens its own panel (Remind me) shows beside the
    // message; anything else runs with focus back where it was.
    if (control.hasAttribute('aria-expanded')) control.focus({ preventScroll: true });
    else back?.focus({ preventScroll: true });
  });
  return { at, messageId, actions, back };
}

/** Right click, a long press and the menu key, listened for once on the column. */
function useOpeners(column: RefObject<HTMLElement | null>, setOpen: (open: Open | null) => void) {
  useEffect(() => {
    const root = column.current;
    if (!root) return;
    let hold: { timer: number; x: number; y: number } | null = null;
    let heldOpen = false;
    const letGo = () => {
      if (hold) window.clearTimeout(hold.timer);
      hold = null;
    };

    const onContextMenu = (event: MouseEvent) => {
      const row = rowOf(event.target);
      if (!row) return;
      letGo();
      if (heldOpen) {
        // The press already opened it; this is the phone's own long-press event after.
        event.preventDefault();
        heldOpen = false;
        return;
      }
      if (keepsBrowserMenu(event, row)) return;
      event.preventDefault();
      setOpen(menuFor(row, { x: event.clientX, y: event.clientY }));
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch') return;
      const row = rowOf(event.target);
      if (!row || (event.target as Element).closest('a[href], button, img')) return;
      letGo();
      heldOpen = false;
      const at = { x: event.clientX, y: event.clientY };
      const timer = window.setTimeout(() => {
        hold = null;
        heldOpen = true;
        // iOS sends no long-press event after; a later right click is a new one.
        window.setTimeout(() => {
          heldOpen = false;
        }, HELD_FOR_MS);
        navigator.vibrate?.(BUZZ_MS);
        setOpen(menuFor(row, at));
      }, HOLD_MS);
      hold = { timer, ...at };
    };

    const onPointerMove = (event: PointerEvent) => {
      if (!hold) return;
      if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > DRIFT) letGo();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return;
      const row = rowOf(event.target);
      if (!row) return;
      event.preventDefault();
      const box = row.getBoundingClientRect();
      setOpen(menuFor(row, { x: box.right - 8, y: box.top + 8, align: 'end' }));
    };

    root.addEventListener('contextmenu', onContextMenu);
    root.addEventListener('pointerdown', onPointerDown);
    root.addEventListener('pointermove', onPointerMove);
    root.addEventListener('pointerup', letGo);
    root.addEventListener('pointercancel', letGo);
    root.addEventListener('keydown', onKeyDown);
    return () => {
      letGo();
      root.removeEventListener('contextmenu', onContextMenu);
      root.removeEventListener('pointerdown', onPointerDown);
      root.removeEventListener('pointermove', onPointerMove);
      root.removeEventListener('pointerup', letGo);
      root.removeEventListener('pointercancel', letGo);
      root.removeEventListener('keydown', onKeyDown);
    };
  }, [column, setOpen]);
}
