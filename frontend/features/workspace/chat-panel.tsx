'use client';

import { type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useRef } from 'react';
import { Kbd } from '../../components/ui/kbd.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOverlay } from '../../lib/use-overlay.ts';
import { useSwipeAway } from '../../lib/use-swipe-away.ts';
import { ChatBody } from './chat-body.tsx';
import type { FrameChat } from './frame-chat.tsx';
import { CHAT_MIN_WIDTH, CHAT_STEP, isChatShortcut, type useChatPanel } from './use-chat-panel.ts';

type Panel = ReturnType<typeof useChatPanel>;

/** The top bar's way back in, once the chat is shut. */
const chatToggle = () => document.querySelector<HTMLElement>('[data-chat-toggle]');

/** Shut the chat and leave focus on the way back, not lost at the top of the page. */
function closeChat(panel: Panel) {
  panel.setOpen(false);
  requestAnimationFrame(() => chatToggle()?.focus());
}

/** Ctrl `: open with the cursor in the message box, or close through `shut`. */
function useChatShortcut(panel: Panel, body: RefObject<HTMLDivElement | null>, shut: () => void) {
  const latest = useRef({ panel, shut });
  latest.current = { panel, shut };
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (!isChatShortcut(event) || event.defaultPrevented) return;
      event.preventDefault();
      if (latest.current.panel.open) return latest.current.shut();
      latest.current.panel.setOpen(true);
      requestAnimationFrame(() => body.current?.querySelector('textarea')?.focus());
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [body]);
}

/** The left edge, dragged or moved with the arrow, Home and End keys, sets the width. */
function ResizeEdge({ panel }: { panel: Panel }) {
  const { t } = useT();
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const right = handle.parentElement?.getBoundingClientRect().right ?? window.innerWidth;
    const move = (moved: globalThis.PointerEvent) => panel.setWidth(right - moved.clientX);
    // Ended however it ends: let go, interrupted, or capture lost.
    const ends = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;
    const up = () => {
      handle.removeEventListener('pointermove', move);
      for (const end of ends) handle.removeEventListener(end, up);
    };
    handle.addEventListener('pointermove', move);
    for (const end of ends) handle.addEventListener(end, up);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const to: Record<string, number> = {
      ArrowLeft: panel.width + CHAT_STEP,
      ArrowRight: panel.width - CHAT_STEP,
      Home: CHAT_MIN_WIDTH,
      End: panel.maxWidth,
    };
    const next = to[event.key];
    if (next === undefined) return;
    event.preventDefault();
    panel.setWidth(next);
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a draggable splitter has no element of its own
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={t('chat.width')}
      aria-valuenow={panel.width}
      aria-valuemin={CHAT_MIN_WIDTH}
      aria-valuemax={panel.maxWidth}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-1.5 z-10 w-3 cursor-col-resize touch-none outline-none transition-colors hover:bg-accent/20 focus-visible:bg-accent/30 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
    />
  );
}

/** The header's way out, with its shortcut shown on a wide screen. */
function HideChatButton({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      title={t('chat.hideKey')}
      aria-keyshortcuts="Control+`"
      className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {/* Named by hidden text, with the shortcut shown but not read (C9). */}
      <span className="sr-only">{t('chat.hide')}</span>
      <span aria-hidden="true" className="hidden xl:inline-flex">
        <Kbd>Ctrl</Kbd>
        <Kbd>`</Kbd>
      </span>
      <span aria-hidden="true" className="px-0.5 text-sm leading-none">
        ×
      </span>
    </button>
  );
}

/**
 * Chat, on the right: the open room (chosen at its top, the one place
 * rooms are listed), the people in the workspace, and the conversation.
 * Beside the board on a wide screen, over it on a narrow one, where it
 * slides back out to its edge as it closes and a finger can swipe it
 * there. Ctrl ` opens and closes it from anywhere.
 */
export function ChatPanel({ panel, ...chat }: FrameChat & { panel: Panel }) {
  const body = useRef<HTMLDivElement>(null);
  const aside = useRef<HTMLElement>(null);
  const { t } = useT();
  const overlaid = panel.open && panel.overlay;
  const slideOut = useLeaving(aside, () => closeChat(panel), overlaid ? 'chat' : null);
  // Over the page it slides away; beside the board it simply goes.
  const shut = overlaid ? slideOut : () => closeChat(panel);
  useSwipeAway(aside, shut, overlaid ? 'chat' : null);
  useChatShortcut(panel, body, shut);
  useOverlay({
    active: overlaid,
    onClose: shut,
    panel: aside,
    returnFocus: chatToggle,
  });

  // Until the saved state is read, a wide screen keeps the panel's room
  // beside the work, where it opens by itself, so the board does not jump
  // sideways when it arrives. Elsewhere it starts shut, so nothing is kept.
  if (!panel.ready) {
    if (!panel.reserve) return null;
    return (
      <div
        aria-hidden="true"
        style={{ width: panel.width }}
        className="hidden shrink-0 border-l border-line bg-raised lg:block"
      />
    );
  }
  if (!panel.open) return null;

  const content = (
    <aside
      ref={aside}
      aria-label={t('nav.chat')}
      {...(panel.overlay ? { role: 'dialog', 'aria-modal': true } : {})}
      style={panel.overlay ? undefined : { width: panel.width }}
      className={`flex shrink-0 flex-col border-l border-line bg-raised ${
        panel.overlay
          ? 'sheet-panel fixed inset-y-0 right-0 z-30 w-full max-w-md overscroll-contain pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] shadow-2xl shadow-black/30'
          : 'relative'
      }`}
    >
      {panel.overlay ? null : <ResizeEdge panel={panel} />}
      <ChatBody
        {...chat}
        keysActive={panel.open}
        headerEnd={<HideChatButton onClick={shut} />}
        messagesRef={body}
      />
    </aside>
  );

  if (!panel.overlay) return content;
  return (
    <>
      <button
        type="button"
        aria-label={t('chat.closePanel')}
        onClick={shut}
        className="sheet-backdrop fixed inset-0 z-20 bg-black/40"
        tabIndex={-1}
      />
      {content}
    </>
  );
}
