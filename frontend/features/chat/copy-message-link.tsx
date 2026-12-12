'use client';

import { messageHref } from '../../lib/links.ts';
import { useCopy } from '../../lib/use-copy.ts';
import type { ChatMessage } from './types.ts';

/**
 * Copy a link to a message: it opens its room, scrolled to the message and
 * marked, for anyone in the workspace.
 */
export function CopyMessageLink({
  workspaceId,
  message,
}: {
  workspaceId: string;
  message: ChatMessage;
}) {
  const { said, copy } = useCopy();
  const link = () =>
    `${window.location.origin}${messageHref(workspaceId, message.channelId, message.id)}`;
  return (
    <button
      type="button"
      onClick={() => void copy(link())}
      className="rounded px-1.5 py-0.5 text-[10px] text-faint hover:text-content"
    >
      <span aria-live="polite">
        {said === 'copied' ? 'Copied' : said === 'failed' ? 'Could not copy' : 'Copy link'}
      </span>
    </button>
  );
}

/** Copy a message's words as written, without picking them out by hand. */
export function CopyMessageText({ message }: { message: ChatMessage }) {
  const { said, copy } = useCopy();
  if (!message.body) return null;
  return (
    <button
      type="button"
      onClick={() => void copy(message.body)}
      className="rounded px-1.5 py-0.5 text-[10px] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {said === 'copied' ? 'Copied' : said === 'failed' ? 'Could not copy' : 'Copy text'}
      </span>
    </button>
  );
}
