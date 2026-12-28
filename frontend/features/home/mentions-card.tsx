'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  describeNotification,
  notificationHref,
  subjectFace,
} from '../../lib/notification-text.ts';
import { formatRelative } from '../../lib/time.ts';
import { useInbox } from '../../lib/use-inbox.ts';
import { CardLoading, HOME_TIME, HomeCard } from './home-card.tsx';
import { WIDGET_TINTS } from './home-widgets.ts';

/** As many as fit a card at a glance; the inbox has the rest. */
const SHOWN = 6;

/**
 * Where you were mentioned, newest first, unread marked, from the same
 * inbox the bell reads (one request for both). Opening one marks it read.
 */
export function MentionsCard() {
  const queryClient = useQueryClient();
  const { t } = useT();
  const inbox = useInbox();
  const markRead = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.read'], { params: { notificationId: id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const mentions = (inbox.data?.notifications ?? []).filter((item) => item.kind === 'mention');
  const unread = mentions.filter((item) => !item.readAt).length;

  return (
    <HomeCard
      id="home-mentions"
      tint={WIDGET_TINTS.mentions}
      title={t('home.mentions')}
      aside={
        unread > 0 ? (
          <span className="text-xs">{t('home.unreadCount', { count: unread })}</span>
        ) : null
      }
    >
      {inbox.isPending ? (
        <CardLoading />
      ) : inbox.isError ? (
        <p className="text-sm text-faint">{t('home.mentionsFailed')}</p>
      ) : mentions.length === 0 ? (
        <p className="text-sm text-faint">{t('home.noMentions')}</p>
      ) : (
        // Rows reach out by their own padding, so their words share the card's edge.
        <ul className="-mx-3 space-y-1">
          {mentions.slice(0, SHOWN).map((item) => (
            <MentionRow
              key={item.id}
              item={item}
              onOpen={() => {
                if (!item.readAt) markRead.mutate(item.id);
              }}
            />
          ))}
        </ul>
      )}
    </HomeCard>
  );
}

type Mention = NonNullable<ReturnType<typeof useInbox>['data']>['notifications'][number];

/** One mention: who, on what, when, and the start of what they wrote. */
function MentionRow({ item, onOpen }: { item: Mention; onOpen: () => void }) {
  const { t, locale } = useT();
  const text = describeNotification(item, undefined, undefined, locale);
  // As the Inbox sets it: an issue key as code, a room or a place in the body face.
  const issueKey = subjectFace(item, text.subject ?? null) === 'issue';
  return (
    <li>
      <Link
        href={notificationHref(item)}
        onClick={onOpen}
        className="block rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-content/5 focus-visible:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      >
        <span className="flex items-baseline gap-2">
          {item.readAt ? null : (
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 shrink-0 -translate-y-px rounded-full bg-accent"
            />
          )}
          <span className="min-w-0 truncate text-muted">
            <span className="text-content">{text.actor}</span> {t('home.in')}{' '}
            <span className={issueKey ? 'font-mono text-xs' : 'text-content'}>
              {text.subject ?? t('home.anIssue')}
            </span>
            <span className="sr-only">{item.readAt ? '' : t('home.commaUnread')}</span>
          </span>
          <span className={`ml-auto shrink-0 ${HOME_TIME}`}>
            {formatRelative(new Date(item.createdAt))}
          </span>
        </span>
        {text.body ? (
          <span className="mt-1 line-clamp-2 block text-[0.8125rem] leading-snug text-muted">
            {text.body}
          </span>
        ) : null}
      </Link>
    </li>
  );
}
