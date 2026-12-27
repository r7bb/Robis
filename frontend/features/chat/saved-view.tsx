'use client';

import { contracts, plainWords } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { messageHref } from '../../lib/links.ts';
import { formatExact } from '../../lib/time.ts';
import { ReplyQuoteLine } from './message-reply.tsx';
import { savedMessagesKey } from './message-save.tsx';

/**
 * The chat messages you saved, the latest saved first: where each was said
 * and by whom, opening at the message, with a way to take it off the list.
 */
export function SavedView({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const saved = useQuery({
    queryKey: savedMessagesKey(workspaceId),
    queryFn: () => call(contracts['savedMessages.list'], { params: { workspaceId } }),
  });
  const unsave = useMutation({
    mutationFn: (messageId: string) =>
      call(contracts['messages.unsave'], { params: { workspaceId, messageId } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: savedMessagesKey(workspaceId) }),
  });

  if (saved.isPending) {
    return (
      <div className="h-32 rounded-lg border border-line bg-raised motion-safe:animate-pulse">
        <span className="sr-only">{t('saved.loading')}</span>
      </div>
    );
  }
  if (saved.isError) {
    return (
      <p role="alert" className="text-sm text-danger-soft">
        {t('saved.loadFailed')}
      </p>
    );
  }
  const items = saved.data.saved;
  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line px-5 py-8 text-center">
        <p className="text-sm text-content">{t('saved.empty')}</p>
        <p className="mt-1 text-sm text-muted">{t('saved.emptyHint')}</p>
      </div>
    );
  }
  return (
    <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-raised">
      {items.map((item) => (
        <li key={item.id} className="flex items-start gap-3 px-4 py-3">
          <Link
            href={messageHref(workspaceId, item.channelId, item.id)}
            className="min-w-0 flex-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            <span className="block text-xs text-faint">
              <span className="font-medium text-content">{item.authorName}</span>{' '}
              {t('saved.inRoom', { room: item.channelName })}
              <span title={t('saved.savedAt', { when: formatExact(item.savedAt) })}>
                {' '}
                · {formatExact(item.createdAt)}
              </span>
            </span>
            {item.replyTo ? <ReplyQuoteLine quote={item.replyTo} /> : null}
            <span className="mt-0.5 line-clamp-3 block whitespace-pre-wrap break-words text-sm text-muted">
              {plainWords(item.body) || t('saved.picture')}
            </span>
          </Link>
          <button
            type="button"
            onClick={() => unsave.mutate(item.id)}
            disabled={unsave.isPending}
            className="shrink-0 rounded px-2 py-1 text-xs text-faint transition-colors hover:text-content disabled:opacity-50"
            aria-label={t('saved.removeLabel', {
              excerpt: plainWords(item.body).slice(0, 40) || t('saved.aPicture'),
            })}
          >
            {t('saved.remove')}
          </button>
        </li>
      ))}
    </ul>
  );
}
