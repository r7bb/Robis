'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { messageHref } from '../../lib/links.ts';
import { useCopy } from '../../lib/use-copy.ts';
import { useShare } from '../../lib/use-share.ts';
import type { ChatMessage } from './types.ts';

/**
 * A link to a message: it opens its room, scrolled to the message and
 * marked, for anyone in the workspace. Shared on a phone, copied elsewhere.
 */
export function CopyMessageLink({
  workspaceId,
  message,
}: {
  workspaceId: string;
  message: ChatMessage;
}) {
  const { way, said, share } = useShare();
  const { t } = useT();
  const label =
    said === 'copied'
      ? t('chat.copied')
      : said === 'failed'
        ? t('chat.couldNotCopy')
        : way === 'share'
          ? t('chat.share')
          : t('chat.copyLink');
  const link = () =>
    `${window.location.origin}${messageHref(workspaceId, message.channelId, message.id)}`;
  return (
    <button
      type="button"
      onClick={() => void share(link())}
      className="rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content"
    >
      <span aria-live="polite">{label}</span>
    </button>
  );
}

/** Copy a message's words as written, without picking them out by hand. */
export function CopyMessageText({ message }: { message: ChatMessage }) {
  const { said, copy } = useCopy();
  const { t } = useT();
  if (!message.body) return null;
  return (
    <button
      type="button"
      onClick={() => void copy(message.body)}
      className="rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {said === 'copied'
          ? t('chat.copied')
          : said === 'failed'
            ? t('chat.couldNotCopy')
            : t('chat.copyText')}
      </span>
    </button>
  );
}
