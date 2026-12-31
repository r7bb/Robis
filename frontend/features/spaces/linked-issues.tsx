'use client';

import { LinkSimpleIcon, XIcon } from '@phosphor-icons/react';
import { contracts, SPACE_THREAD_ISSUES_MAX } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { StatusBadge } from '../../components/ui/badges.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { IssueLinkPicker } from '../issues/issue-link-picker.tsx';
import { type ThreadPage, threadKey } from './spaces-model.ts';

/**
 * Issues linked to a thread: the work a question led to, with where it
 * stands. Anyone who may reply links one, by its key or by searching;
 * whoever linked it, the thread's writer or an admin takes it off.
 */

type Linked = ThreadPage['thread']['linkedIssues'][number];

const QUIET =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

function IssuePicker({
  workspaceId,
  threadId,
  linkedIds,
  onClose,
}: {
  workspaceId: string;
  threadId: string;
  linkedIds: ReadonlySet<string>;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const link = useMutation({
    mutationFn: (issueId: string) =>
      call(contracts['spaces.linkIssue'], { params: { workspaceId, threadId, issueId } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) });
      onClose();
    },
  });
  return (
    <IssueLinkPicker
      workspaceId={workspaceId}
      linkedIds={linkedIds}
      pending={link.isPending}
      error={link.error}
      onPick={(issueId) => link.mutate(issueId)}
      onClose={onClose}
    />
  );
}

function LinkedRow({
  workspaceId,
  threadId,
  issue,
  mayUnlink,
}: {
  workspaceId: string;
  threadId: string;
  issue: Linked;
  mayUnlink: boolean;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const unlink = useMutation({
    mutationFn: () =>
      call(contracts['spaces.unlinkIssue'], {
        params: { workspaceId, threadId, issueId: issue.id },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) }),
  });
  return (
    <li className="group flex items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface">
      <Link
        href={issueHref(workspaceId, issue.id)}
        className="flex min-w-0 flex-1 items-baseline gap-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <span className="shrink-0 font-mono text-xs text-faint">{issue.key}</span>
        <span className="min-w-0 truncate text-content group-hover:underline">{issue.title}</span>
      </Link>
      <StatusBadge status={issue.status} />
      {mayUnlink ? (
        <button
          type="button"
          onClick={() => unlink.mutate()}
          disabled={unlink.isPending}
          aria-label={t('linked.unlinkKey', { key: issue.key })}
          title={t('linked.unlink')}
          className="rounded-md p-1 text-faint transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          <XIcon size={12} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}

export function LinkedIssues({
  workspaceId,
  threadId,
  threadAuthorId,
  issues,
  me,
  mayLink,
  mayModerate,
}: {
  workspaceId: string;
  threadId: string;
  threadAuthorId: string;
  issues: readonly Linked[];
  me: string | null;
  /** May reply here, so may link: false once the space is archived. */
  mayLink: boolean;
  mayModerate: boolean;
}) {
  const [picking, setPicking] = useState(false);
  const { t } = useT();
  if (issues.length === 0 && !mayLink) return null;
  const linkedIds = new Set(issues.map((issue) => issue.id));
  const roomForMore = mayLink && issues.length < SPACE_THREAD_ISSUES_MAX;
  const opener = roomForMore && !picking;
  if (issues.length === 0 && !picking) {
    return (
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-line px-3 py-1.5 text-xs text-muted transition-colors hover:border-accent-soft/60 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <LinkSimpleIcon size={14} aria-hidden="true" />
        {t('linked.ledTo')}
      </button>
    );
  }
  return (
    <section aria-labelledby="linked-issues" className="mt-4 rounded-xl border border-line p-3">
      <div className="flex items-center gap-2 px-2">
        <h2 id="linked-issues" className="text-xs font-medium text-muted">
          {t('linked.heading')}
          {issues.length > 0 ? <span className="ml-1.5 text-faint">{issues.length}</span> : null}
        </h2>
        {opener ? (
          <button type="button" onClick={() => setPicking(true)} className={`${QUIET} ml-auto`}>
            {t('linked.link')}
          </button>
        ) : null}
      </div>
      {issues.length > 0 ? (
        <ul className="mt-1.5">
          {issues.map((issue) => (
            <LinkedRow
              key={issue.id}
              workspaceId={workspaceId}
              threadId={threadId}
              issue={issue}
              mayUnlink={issue.linkedBy === me || threadAuthorId === me || mayModerate}
            />
          ))}
        </ul>
      ) : null}
      {picking ? (
        <div className="px-2">
          <IssuePicker
            workspaceId={workspaceId}
            threadId={threadId}
            linkedIds={linkedIds}
            onClose={() => setPicking(false)}
          />
        </div>
      ) : null}
    </section>
  );
}
