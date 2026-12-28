'use client';

import { plainWords } from '@robis/shared';
import { createContext, type ReactNode, useCallback, useContext, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { revealBriefly } from '../../lib/use-scroll-to-hash.ts';
import { SEEK_MESSAGE } from './chat-place.ts';
import type { ChannelSummary, ChatMessage } from './types.ts';

/**
 * Replies in chat, as WhatsApp and Slack have them: Reply on a message puts
 * "Replying to …" above the message box, and the message sent carries a
 * quote of the one it answers, which jumps back to it.
 */

type Quote = NonNullable<ChatMessage['replyTo']>;

const ReplyContext = createContext<((message: ChatMessage) => void) | null>(null);

/** Given by the open room when its reader may post there. */
export const ReplyProvider = ReplyContext.Provider;

/** Reply's handler for the open room, or null when its reader may not post. */
export function useReplyStart(): ((message: ChatMessage) => void) | null {
  return useContext(ReplyContext);
}

/** Reply, among a message's actions: answer this one, quoted above yours. */
export function ReplyButton({ message }: { message: ChatMessage }) {
  const replyTo = useContext(ReplyContext);
  const { t } = useT();
  if (!replyTo) return null;
  return (
    <button
      type="button"
      onClick={() => replyTo(message)}
      aria-label={t('chat.replyTo', { name: message.authorName })}
      className="rounded px-1.5 py-0.5 text-[0.625rem] text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {t('chat.reply')}
    </button>
  );
}

/** What a quote says of the message: its first words, or that it is a picture. */
function gist(excerpt: string, picture: boolean, t: ReturnType<typeof useT>['t']): string {
  if (excerpt) return excerpt;
  return picture ? t('chat.picture') : t('chat.message');
}

const QUOTE_LOOK =
  'mb-0.5 flex max-w-full items-baseline gap-1.5 rounded border-l-2 border-accent-soft/60 bg-surface/60 py-0.5 pr-2 pl-2 text-left text-xs text-faint';

/** Who said the answered message and the start of it. */
function QuoteWords({ quote }: { quote: Quote }) {
  const { t } = useT();
  return (
    <>
      <span className="shrink-0 font-medium text-muted">{quote.authorName}</span>
      <span className="truncate">{gist(quote.excerpt, quote.picture, t)}</span>
    </>
  );
}

/**
 * The message a reply answers, above the reply's words: who said it and the
 * start of it. Pressed, it brings that message into view when it is loaded.
 */
export function ReplyQuote({ quote }: { quote: Quote }) {
  const { t } = useT();
  function jump() {
    const target = document.getElementById(`message-${quote.id}`);
    if (target) revealBriefly(target);
    // Further back than is loaded: the room looks for it.
    else window.dispatchEvent(new CustomEvent(SEEK_MESSAGE, { detail: quote.id }));
  }
  return (
    <button
      type="button"
      onClick={jump}
      title={t('chat.goToAnswered')}
      className={`${QUOTE_LOOK} transition-colors hover:text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft`}
    >
      <QuoteWords quote={quote} />
    </button>
  );
}

/** The same quote as words only, in a list whose rows are already links (pins, saved). */
export function ReplyQuoteLine({ quote }: { quote: Quote }) {
  const { t } = useT();
  return (
    <span className={`${QUOTE_LOOK} mt-0.5`}>
      <span className="sr-only">{t('chat.replyingTo')} </span>
      <QuoteWords quote={quote} />
    </span>
  );
}

/** Above the message box while a reply is being written: to whom, and a way out (or Escape). */
export function ReplyBar({
  message,
  onCancel,
}: {
  /** A room's message or a direct one: who wrote it, its words, whether it is a picture. */
  message: Pick<ChatMessage, 'authorName' | 'body'> & { image: object | null };
  onCancel: () => void;
}) {
  const firstLine = plainWords(message.body).trim().split('\n', 1)[0] ?? '';
  const { t } = useT();
  return (
    <div
      data-reply-bar
      className="mb-2 flex items-center gap-2 rounded-md border-l-2 border-accent-soft bg-surface px-2.5 py-1.5 text-xs"
    >
      {/* Said as it appears, as focus has gone to the box below it. */}
      <p role="status" className="min-w-0 flex-1 truncate text-faint">
        {t('chat.replyingTo')} <span className="font-medium text-muted">{message.authorName}</span>
        <span aria-hidden="true"> · </span>
        <span className="sr-only">: </span>
        {gist(firstLine, message.image !== null, t)}
      </p>
      <button
        type="button"
        onClick={onCancel}
        aria-label={t('chat.cancelReply')}
        title={t('chat.cancelReplyKey')}
        className="shrink-0 rounded px-1.5 text-faint hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}

/**
 * The reply being written in the open room: the message it answers (for this
 * room only, and only while that message is still there: another room, or a
 * deleted original, starts afresh), Reply's handler (null when the reader may
 * not post), the bar above the box, and leaving it.
 */
export function useReplying(
  channel: ChannelSummary | null,
  mayPost: boolean,
  messages: readonly ChatMessage[],
): {
  to: ChatMessage | null;
  /** What the message being written answers, for sending it. */
  replyToId: string | undefined;
  start: ((message: ChatMessage) => void) | null;
  cancel: () => void;
  /** Once a reply to this message is sent: leaves it, unless another was begun meanwhile. */
  sent: (replyToId: string | undefined) => void;
  /** Escape's handler in the box: only while a reply is written, so Escape is otherwise free. */
  escape: (() => void) | undefined;
  bar: ReactNode;
} {
  const [answering, setAnswering] = useState<ChatMessage | null>(null);
  const here = channel !== null && answering?.channelId === channel.id;
  const to = here && messages.some((m) => m.id === answering?.id) ? answering : null;
  const name = channel?.name ?? '';
  const start = useCallback(
    (message: ChatMessage) => {
      setAnswering(message);
      // Straight to the box, to write the answer.
      document
        .querySelector<HTMLTextAreaElement>(`[data-message-box="#${CSS.escape(name)}"]`)
        ?.focus();
    },
    [name],
  );
  const cancel = useCallback(() => setAnswering(null), []);
  const sent = useCallback((replyToId: string | undefined) => {
    setAnswering((current) => (current && current.id === replyToId ? null : current));
  }, []);
  return {
    to,
    replyToId: to?.id,
    start: channel && mayPost ? start : null,
    cancel,
    sent,
    escape: to ? cancel : undefined,
    bar: to ? <ReplyBar message={to} onCancel={cancel} /> : null,
  };
}
