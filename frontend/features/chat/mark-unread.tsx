'use client';

import { createContext, useContext } from 'react';
import type { ChatMessage } from './types.ts';

type MarkUnread = {
  /** The reader, whose own messages are never unread to them. */
  me: string | null;
  /** Put the reader's place just before this message. */
  markUnreadFrom: (message: ChatMessage) => void;
};

const MarkUnreadContext = createContext<MarkUnread | null>(null);

/** Given by the open room, so each message's actions can offer it. */
export const MarkUnreadProvider = MarkUnreadContext.Provider;

/**
 * Mark the room unread from this message, to come back to it later: it and
 * what came after count as new again, and "New" moves to it. Not on your own
 * messages, which never count as unread to you.
 */
export function MarkUnreadButton({ message }: { message: ChatMessage }) {
  const context = useContext(MarkUnreadContext);
  if (!context || message.authorId === context.me) return null;
  return (
    <button
      type="button"
      onClick={() => context.markUnreadFrom(message)}
      title="Come back to this: it and what follows count as unread"
      aria-label={`Mark unread from ${message.authorName}’s message`}
      className="rounded px-1.5 py-0.5 text-[10px] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      Mark unread
    </button>
  );
}
