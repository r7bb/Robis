'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import { call } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import {
  type ReplyTarget,
  replyErrorWords,
  replyLabelOf,
  replyMaxLengthOf,
  sentHrefOf,
} from '../lib/inbox-reply.ts';
import { inboxReplyDraftBox } from '../lib/kept-draft.ts';
import { isSubmitKey } from '../lib/submit-key.ts';
import { useKeptDraft } from '../lib/use-kept-draft.ts';
import { useOnline } from '../lib/use-online.ts';
import { useModKey } from './ui/kbd.tsx';

/**
 * Posts the answer through the same route the place's own box uses, so the
 * server checks it exactly as it would there. Returns the new answer's id.
 */
async function sendReply(target: ReplyTarget, body: string): Promise<string> {
  const { workspaceId } = target;
  switch (target.place) {
    case 'issue': {
      const sent = await call(contracts['comments.create'], {
        params: { workspaceId, issueId: target.issueId },
        body: { body },
      });
      return sent.comment.id;
    }
    case 'room': {
      const sent = await call(contracts['messages.create'], {
        params: { workspaceId, channelId: target.channelId },
        body: { body, replyToId: target.messageId },
      });
      return sent.message.id;
    }
    case 'direct': {
      const sent = await call(contracts['direct.send'], {
        params: { workspaceId, conversationId: target.conversationId },
        body: { body },
      });
      return sent.message.id;
    }
    case 'thread': {
      const sent = await call(contracts['spaces.reply'], {
        params: { workspaceId, threadId: target.threadId },
        body: target.parentId ? { body, parentId: target.parentId } : { body },
      });
      return sent.reply.id;
    }
    case 'post': {
      const sent = await call(contracts['posts.comment'], {
        params: { workspaceId, postId: target.postId },
        body: { body },
      });
      return sent.comment.id;
    }
  }
}

const FIELD =
  'block max-h-48 min-h-[4.5rem] w-full resize-y rounded-md border border-line bg-raised px-2.5 py-2 text-sm text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET =
  'inline-flex min-h-11 items-center rounded-md px-3 text-xs text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft md:min-h-0 md:px-2 md:py-1';
const SEND =
  'inline-flex min-h-11 items-center rounded-md bg-accent px-3 text-xs font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft active:scale-[0.98] disabled:opacity-50 md:min-h-0 md:px-2.5 md:py-1';

/**
 * The box under an inbox entry for answering it where it was said. Its words
 * are kept on this device per entry, so closing it, or the panel, loses
 * nothing. Command or Control and Enter sends, Escape closes. Offline it
 * keeps the words but does not send: none of these routes queue.
 */
export function InboxReplyBox({
  entryId,
  target,
  onSent,
  onClose,
}: {
  entryId: string;
  target: ReplyTarget;
  /** Sent: where to see the answer. */
  onSent: (href: string) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { t, locale } = useT();
  const [body, setBody] = useState('');
  const [sentHref, setSentHref] = useState<string | null>(null);
  useKeptDraft(inboxReplyDraftBox(entryId), body, setBody);
  const online = useOnline();
  const mod = useModKey();
  const field = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const send = useMutation({
    mutationFn: (words: string) => sendReply(target, words),
    retry: false,
    onSuccess: (sentId) => {
      // Emptied first, so the kept draft is forgotten before the box goes.
      setBody('');
      setSentHref(sentHrefOf(target, sentId));
      if (target.place === 'issue') {
        void queryClient.invalidateQueries({
          queryKey: ['comments', target.workspaceId, target.issueId],
        });
      }
    },
  });

  useEffect(() => {
    field.current?.focus();
  }, []);

  // Once the empty box has been written down as no draft, it can close.
  useEffect(() => {
    if (sentHref && body === '') onSent(sentHref);
  }, [sentHref, body, onSent]);

  const words = body.trim();
  const ready = words.length > 0 && online && !send.isPending && !sentHref;

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (ready) send.mutate(words);
  }

  return (
    <form
      data-inbox-reply
      onSubmit={submit}
      className="space-y-2 border-t border-line bg-surface px-4 py-3"
    >
      <label htmlFor={fieldId} className="block text-xs font-medium text-muted">
        {replyLabelOf(target, locale)}
      </label>
      <textarea
        id={fieldId}
        ref={field}
        value={body}
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (isSubmitKey(event)) {
            event.preventDefault();
            submit();
            return;
          }
          if (event.key === 'Escape') {
            // Only the box closes, not the panel around it.
            event.preventDefault();
            event.stopPropagation();
            onClose();
          }
        }}
        rows={3}
        maxLength={replyMaxLengthOf(target)}
        aria-describedby={`${fieldId}-hint`}
        className={FIELD}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p id={`${fieldId}-hint`} className="min-w-0 flex-1 text-[0.6875rem] text-faint">
          {online ? t('inboxReply.hint', { mod }) : t('inboxReply.offline')}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={onClose} className={QUIET}>
            {t('inboxReply.cancel')}
          </button>
          <button type="submit" disabled={!ready} className={SEND}>
            {send.isPending ? t('inboxReply.sending') : t('inboxReply.send')}
          </button>
        </div>
      </div>
      {send.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {replyErrorWords(send.error, locale)}
        </p>
      ) : null}
    </form>
  );
}

/** After an answer is sent: a short word, and the way to see it where it went. */
export function ReplySent({ href, onFollow }: { href: string | null; onFollow: () => void }) {
  const { t } = useT();
  return (
    <div role="status" aria-live="polite">
      {href ? (
        <p className="flex items-center gap-2 px-4 pb-2 text-xs text-muted">
          <span className="font-medium text-content">{t('inboxReply.sent')}</span>
          <Link
            href={href}
            onClick={onFollow}
            className="rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('inboxReply.seeIt')}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
