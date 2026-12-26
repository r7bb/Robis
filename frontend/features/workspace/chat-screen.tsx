'use client';

import { useRef } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useKeyboardCover } from '../../lib/keyboard-cover.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { ChatBody } from './chat-body.tsx';
import { useFrameChat } from './frame-chat.tsx';

/**
 * Chat as a screen of its own, the phone's way to it: the same chat as the
 * panel beside the board, filling the space between the top bar and the
 * tabs, with nothing to slide, swipe or close. The room open is the
 * frame's, so a room link (`?channel=`) or a room chosen anywhere shows
 * here too. The message box stays above the on-screen keyboard. On a wide
 * screen it is laid out as chat apps on the web are: every room listed
 * down the left, the open one named over its conversation.
 */
export function ChatScreen() {
  const chat = useFrameChat();
  const screen = useRef<HTMLElement>(null);
  const cover = useKeyboardCover(screen);
  const { t } = useT();
  usePageTitle(chat?.channel ? `#${chat.channel.name}` : null, t('nav.chat'));

  return (
    <section
      ref={screen}
      aria-label={t('nav.chat')}
      style={cover > 0 ? { paddingBottom: cover } : undefined}
      className="flex h-full min-h-0 flex-col overscroll-contain bg-raised pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    >
      {chat ? (
        <ChatBody {...chat} keysActive rail />
      ) : (
        <p role="status" className="px-4 py-6 text-sm text-muted">
          {t('chat.opening')}
        </p>
      )}
    </section>
  );
}
