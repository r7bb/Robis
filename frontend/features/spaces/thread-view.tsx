'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { replyDraftBox } from '../../lib/kept-draft.ts';
import { spaceHref, spacesHref, threadHref } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { factsOf, personTitle } from '../../lib/person-title.ts';
import { ago } from '../../lib/time.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import { useMyId, usePeople } from '../../lib/use-people.ts';
import { useScrollToHash } from '../../lib/use-scroll-to-hash.ts';
import { openCapture, threadIssueStart } from '../capture/capture.ts';
import { LinkedDecisions, RecordDecisionLink } from '../decisions/decision-parts.tsx';
import type { Reaction } from '../feed/feed-model.ts';
import { MentionText } from '../feed/mention-text.tsx';
import { ReactionBar } from '../feed/reaction-bar.tsx';
import { RemindMe } from '../reminders/remind-me.tsx';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { CopySpaceLink } from './copy-space-link.tsx';
import { DuplicateNote, MarkDuplicate } from './duplicate-thread.tsx';
import { FollowThread } from './follow-thread.tsx';
import { LinkedIssues } from './linked-issues.tsx';
import { ReplyBox, ReplyList, type TreeContext } from './reply-tree.tsx';
import { PinnedChip, SolvedChip } from './solved-chip.tsx';
import { ArchivedNote, KindChip } from './space-view.tsx';
import {
  nestReplies,
  type Reply,
  repliesLine,
  spacesKey,
  type ThreadPage,
  threadKey,
} from './spaces-model.ts';
import { EditedMark, ThreadEditor } from './word-edit.tsx';

/**
 * A thread: what was asked or shared, the reply marked as the answer
 * lifted to the top, then every reply as a tree.
 */

type Thread = ThreadPage['thread'];

/** A thread's title, who started it and when, and its words; or the editor in their place. */
function ThreadWords({
  workspaceId,
  thread,
  people,
  me,
  editing,
  onDone,
}: {
  workspaceId: string;
  thread: Thread;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  editing: boolean;
  onDone: () => void;
}) {
  const author = people.get(thread.authorId);
  const { t, locale } = useT();
  const name = author?.name ?? t('spaces.someone');
  return (
    <>
      {editing ? (
        <ThreadEditor workspaceId={workspaceId} thread={thread} me={me} onDone={onDone} />
      ) : (
        <h1 className="mt-2 text-pretty text-xl font-semibold tracking-tight text-content">
          {thread.title}
        </h1>
      )}
      <div className="mt-2 flex items-center gap-2 text-xs text-faint">
        <Avatar name={name} seed={thread.authorId} avatar={author?.avatar ?? null} size="sm" />
        <span>
          <span title={personTitle(name, factsOf(author), new Date(), locale)}>{name}</span> ·{' '}
          {ago(thread.createdAt)} · {repliesLine(thread.replyCount, locale)}
        </span>
        <EditedMark at={thread.editedAt} />
      </div>
      {thread.body && !editing ? (
        <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-content">
          <MentionText text={thread.body} workspaceId={workspaceId} people={people} me={me} />
        </p>
      ) : null}
    </>
  );
}

function ThreadArticle({
  workspaceId,
  thread,
  people,
  me,
  mayRemove,
  mayFile,
  mayPin,
  mayRecordDecision,
  onMarkDuplicate,
}: {
  workspaceId: string;
  thread: Thread;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  mayRemove: boolean;
  /** Whether you can file issues, so can make one of this thread. */
  mayFile: boolean;
  /** Whether you moderate spaces, so can pin a thread to the top of its own. */
  mayPin: boolean;
  /** Whether you can propose decisions, so can record one from this thread. */
  mayRecordDecision: boolean;
  /** Opens the finder for the thread that asked this first; null when you may not. */
  onMarkDuplicate: (() => void) | null;
}) {
  const router = useRouter();
  const { t } = useT();
  const [editing, setEditing] = useState(false);
  // Only whoever started it changes its words, and not once its space is archived.
  const mayEdit = me === thread.authorId && !thread.spaceArchived;
  const queryClient = useQueryClient();
  const react = useMutation({
    mutationFn: ({ reaction, on }: { reaction: Reaction; on: boolean }) =>
      call(contracts[on ? 'spaces.react' : 'spaces.unreact'], {
        params: { workspaceId, targetId: thread.id, reaction },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, thread.id) }),
  });
  const remove = useMutation({
    mutationFn: () =>
      call(contracts['spaces.deleteThread'], { params: { workspaceId, threadId: thread.id } }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      router.push(spaceHref(workspaceId, thread.spaceId));
    },
  });
  const pin = useMutation({
    mutationFn: async (on: boolean) => {
      const params = { workspaceId, threadId: thread.id };
      if (on) await call(contracts['spaces.pin'], { params });
      else await call(contracts['spaces.unpin'], { params });
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, thread.id) });
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
    },
  });
  return (
    <article className="mt-3 rounded-2xl border border-line bg-raised p-5 shadow-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <KindChip kind={thread.kind} />
        {thread.pinnedAt ? <PinnedChip /> : null}
        {thread.solved ? <SolvedChip /> : null}
      </div>
      <ThreadWords
        workspaceId={workspaceId}
        thread={thread}
        people={people}
        me={me}
        editing={editing}
        onDone={() => setEditing(false)}
      />
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <ReactionBar
          reactions={thread.reactions}
          people={people}
          me={me}
          pending={react.isPending}
          onToggle={(reaction, on) => react.mutate({ reaction, on })}
        />
        <div className="ml-auto flex items-center gap-1">
          <RemindMe workspaceId={workspaceId} about="thread" id={thread.id} />
          <FollowThread
            workspaceId={workspaceId}
            threadId={thread.id}
            following={thread.followingThread}
          />
          <CopySpaceLink href={threadHref(workspaceId, thread.id)} title={thread.title} />
          {mayEdit && !editing ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('rules.edit')}
            </button>
          ) : null}
          {mayPin ? (
            <button
              type="button"
              onClick={() => pin.mutate(!thread.pinnedAt)}
              disabled={pin.isPending}
              aria-pressed={Boolean(thread.pinnedAt)}
              className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              {thread.pinnedAt ? t('thread.unpin') : t('thread.pin')}
            </button>
          ) : null}
          {onMarkDuplicate ? (
            <button
              type="button"
              onClick={onMarkDuplicate}
              className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('thread.askedBefore')}
            </button>
          ) : null}
          {mayFile ? (
            <button
              type="button"
              onClick={() =>
                openCapture(
                  null,
                  threadIssueStart(
                    thread.title,
                    new URL(threadHref(workspaceId, thread.id), window.location.origin).href,
                  ),
                )
              }
              className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('thread.makeIssue')}
            </button>
          ) : null}
          {mayRecordDecision ? (
            <RecordDecisionLink workspaceId={workspaceId} kind="thread" refId={thread.id} />
          ) : null}
          {mayRemove ? (
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="rounded-md px-2 py-1 text-xs text-muted hover:bg-surface hover:text-content disabled:opacity-50"
            >
              {t('thread.takeDown')}
            </button>
          ) : null}
        </div>
      </div>
      {pin.error ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {pin.error.message}
        </p>
      ) : null}
    </article>
  );
}

function AnswerCard({ answer, people }: { answer: Reply; people: ReadonlyMap<string, Member> }) {
  const { t } = useT();
  return (
    <a
      href={`#reply-${answer.id}`}
      className="mt-4 block rounded-xl bg-emerald-500/10 p-4 ring-1 ring-emerald-400/40 transition-colors hover:bg-emerald-500/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <p className="text-xs font-semibold text-emerald-300">
        {t('thread.answeredBy', { name: people.get(answer.authorId)?.name ?? t('thread.someone') })}
      </p>
      <p className="mt-1 line-clamp-3 text-sm text-content">{answer.body}</p>
    </a>
  );
}

/** Who may do what on this thread. */
function permissionsOn(thread: Thread, me: string | null, role: Role | undefined) {
  const moderator = role ? can(role, 'post:delete_any') : false;
  const asker = me === thread.authorId;
  return {
    mayMark: thread.kind === 'question' && (asker || moderator),
    mayModerate: moderator,
    // An archived space reads, but takes no replies; nor does a thread asked before.
    mayReply:
      !thread.spaceArchived && !thread.duplicateOfId && (role ? can(role, 'post:comment') : false),
    mayMarkDuplicate: asker || moderator,
    mayRemove: asker || moderator,
  };
}

function Loaded({
  workspaceId,
  page,
  people,
  me,
  role,
}: {
  workspaceId: string;
  page: ThreadPage;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  role: Role | undefined;
}) {
  const { thread, replies, truncated } = page;
  const tree = useMemo(() => nestReplies(replies), [replies]);
  const { mayRemove, mayMarkDuplicate, ...may } = permissionsOn(thread, me, role);
  const mayRecordDecision = role ? can(role, 'decision:propose') : false;
  const [markingDuplicate, setMarkingDuplicate] = useState(false);
  // Replies with a half-written answer waiting beneath them on this device.
  const drafts = useKeptDraftBoxes(replies.map((reply) => replyDraftBox(thread.id, reply.id)));
  const ctx: TreeContext = {
    drafts,
    workspaceId,
    threadId: thread.id,
    people,
    me,
    ...may,
    solvedReplyId: thread.solvedReplyId,
  };
  const answer = replies.find((r) => r.id === thread.solvedReplyId && !r.deleted);
  const { t } = useT();
  return (
    <>
      <nav aria-label={t('top.breadcrumb')} className="flex gap-1.5 text-xs text-faint">
        <Link href={spacesHref(workspaceId)} className="hover:text-content hover:underline">
          {t('nav.spaces')}
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href={spaceHref(workspaceId, thread.spaceId)}
          className="hover:text-content hover:underline"
        >
          {thread.spaceName}
        </Link>
      </nav>
      <ThreadArticle
        workspaceId={workspaceId}
        thread={thread}
        people={people}
        me={me}
        mayRemove={mayRemove}
        mayFile={role ? can(role, 'issue:create') : false}
        mayPin={may.mayModerate}
        mayRecordDecision={mayRecordDecision}
        onMarkDuplicate={
          mayMarkDuplicate && !thread.duplicateOfId && !markingDuplicate
            ? () => setMarkingDuplicate(true)
            : null
        }
      />
      {thread.duplicateOf ? (
        <DuplicateNote
          workspaceId={workspaceId}
          threadId={thread.id}
          first={thread.duplicateOf}
          mayMark={mayMarkDuplicate}
        />
      ) : null}
      {markingDuplicate ? (
        <MarkDuplicate
          workspaceId={workspaceId}
          threadId={thread.id}
          title={thread.title}
          onClose={() => setMarkingDuplicate(false)}
        />
      ) : null}
      <LinkedIssues
        workspaceId={workspaceId}
        threadId={thread.id}
        threadAuthorId={thread.authorId}
        issues={thread.linkedIssues}
        me={me}
        mayLink={may.mayReply}
        mayModerate={may.mayModerate}
      />
      {answer ? <AnswerCard answer={answer} people={people} /> : null}
      {answer && mayRecordDecision ? (
        <div className="mt-1 flex justify-end">
          <RecordDecisionLink workspaceId={workspaceId} kind="reply" refId={answer.id} />
        </div>
      ) : null}
      <LinkedDecisions
        workspaceId={workspaceId}
        kind="thread"
        refId={thread.id}
        mayRecord={false}
      />
      {ctx.mayReply ? (
        <div className="mt-5">
          <ReplyBox ctx={ctx} label={t('thread.replyTo')} />
        </div>
      ) : null}
      {thread.spaceArchived ? <ArchivedNote what="thread" /> : null}
      <section aria-label={t('thread.replies')} className="mt-6">
        {tree.length === 0 ? (
          <p className="text-sm text-faint">{t('thread.noReplies')}</p>
        ) : (
          <ReplyList nodes={tree} ctx={ctx} />
        )}
        {truncated ? <p className="mt-3 text-xs text-faint">{t('thread.truncated')}</p> : null}
      </section>
    </>
  );
}

export function ThreadView({ workspaceId, threadId }: { workspaceId: string; threadId: string }) {
  const { role } = useWorkspaceRole();
  const { people } = usePeople(workspaceId);
  const me = useMyId();
  const page = useQuery({
    queryKey: threadKey(workspaceId, threadId),
    queryFn: () => call(contracts['spaces.thread'], { params: { workspaceId, threadId } }),
  });
  // A link to one reply (from the inbox, search or the leaders) opens at it.
  useScrollToHash(Boolean(page.data));
  usePageTitle(page.data?.thread.title);
  const { t } = useT();

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      {page.isError ? (
        <p role="alert" className="text-sm text-muted">
          {t('thread.unloaded')}{' '}
          <Link href={spacesHref(workspaceId)} className="text-accent-soft hover:underline">
            {t('thread.back')}
          </Link>
        </p>
      ) : page.data ? (
        <Loaded workspaceId={workspaceId} page={page.data} people={people} me={me} role={role} />
      ) : (
        <div className="space-y-3" aria-hidden="true">
          <div className="h-6 w-2/3 animate-pulse rounded bg-raised" />
          <div className="h-24 animate-pulse rounded-xl bg-raised" />
        </div>
      )}
    </div>
  );
}
