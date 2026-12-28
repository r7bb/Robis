'use client';

import Link from 'next/link';
import { Avatar } from '../../components/ui/avatar.tsx';
import type { Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { threadHref } from '../../lib/links.ts';
import { ago } from '../../lib/time.ts';
import { KINDS } from '../spaces/spaces-model.ts';
import type { FeedItem } from './feed-model.ts';

type Thread = Extract<FeedItem, { kind: 'thread' }>['thread'];

/** A new thread in a space you follow: one line to open it, not the whole thing. */
export function ThreadCard({
  workspaceId,
  thread,
  people,
}: {
  workspaceId: string;
  thread: Thread;
  people: ReadonlyMap<string, Member>;
}) {
  const { t } = useT();
  const author = people.get(thread.authorId);
  const name = author?.name ?? t('post.someone');
  return (
    <Link
      href={threadHref(workspaceId, thread.id)}
      className="flex items-center gap-3 rounded-xl border border-line/70 bg-raised px-4 py-3 shadow-card transition-[border-color,transform] duration-[var(--micro)] ease-[var(--ease)] hover:border-accent-soft/50 motion-safe:hover:-translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <Avatar name={name} seed={thread.authorId} avatar={author?.avatar ?? null} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-faint">
          {t('thread.started', { name, space: thread.spaceName })} · {ago(thread.createdAt)}
        </span>
        <span className="block truncate text-sm font-medium text-content">{thread.title}</span>
      </span>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-[0.6875rem] font-medium ring-1 ${KINDS[thread.kind].tone}`}
      >
        {t(`thread.kind.${thread.kind}`)}
      </span>
    </Link>
  );
}
