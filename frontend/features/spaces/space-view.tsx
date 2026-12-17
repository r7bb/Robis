'use client';

import { ArchiveIcon, PencilSimpleIcon } from '@phosphor-icons/react';
import { can, contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type RefObject, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { call, type Member } from '../../lib/api.ts';
import { spacesHref, threadHref } from '../../lib/links.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { factsOf, personTitle } from '../../lib/person-title.ts';
import { ago } from '../../lib/time.ts';
import { usePeople } from '../../lib/use-people.ts';
import { REACTION_MARKS, type Reaction } from '../feed/feed-model.ts';
import { useWorkspaceRole } from '../workspace/page-frame.tsx';
import { DuplicateChip, PinnedChip, SolvedChip } from './solved-chip.tsx';
import { SpaceEdit } from './space-edit.tsx';
import {
  KINDS,
  repliesLine,
  SORTS,
  type Space,
  sortedSpaceHref,
  sortFrom,
  spacesKey,
  type ThreadSort,
  type ThreadSummary,
  tileTone,
} from './spaces-model.ts';
import { ThreadComposer } from './thread-composer.tsx';

/**
 * One space: its threads, most recently active first or sorted another
 * way, and a place to ask or share. A solved question says so on the list.
 */

export function KindChip({ kind }: { kind: ThreadSummary['kind'] }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${KINDS[kind].tone}`}
    >
      {KINDS[kind].label}
    </span>
  );
}

/** The marks reacted with, with nobody counted: faces live on the thread itself. */
function Marks({ reactions }: { reactions: ThreadSummary['reactions'] }) {
  const used = (Object.keys(reactions) as Reaction[]).filter((r) => reactions[r].length > 0);
  if (used.length === 0) return null;
  return (
    <span aria-hidden="true" className="flex gap-0.5 text-xs">
      {used.map((r) => (
        <span key={r}>{REACTION_MARKS[r]}</span>
      ))}
    </span>
  );
}

function ThreadRow({
  workspaceId,
  thread,
  author,
}: {
  workspaceId: string;
  thread: ThreadSummary;
  author: Member | undefined;
}) {
  return (
    <Link
      href={threadHref(workspaceId, thread.id)}
      className="block rounded-xl border border-line bg-raised p-4 shadow-sm transition-[border-color,box-shadow] hover:border-accent-soft/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <KindChip kind={thread.kind} />
        {thread.pinnedAt ? <PinnedChip /> : null}
        {thread.solved ? <SolvedChip /> : null}
        {thread.duplicateOfId ? <DuplicateChip /> : null}
      </div>
      <h3 className="mt-2 text-pretty text-[15px] font-semibold leading-snug text-content">
        {thread.title}
      </h3>
      {thread.excerpt ? (
        <p className="mt-1 line-clamp-2 text-sm text-muted">{thread.excerpt}</p>
      ) : null}
      <div className="mt-3 flex items-center gap-2 text-xs text-faint">
        <Avatar
          name={author?.name ?? 'Someone'}
          seed={thread.authorId}
          avatar={author?.avatar ?? null}
          size="sm"
        />
        <span className="truncate">
          <span title={personTitle(author?.name ?? 'Someone', factsOf(author), new Date())}>
            {author?.name ?? 'Someone'}
          </span>{' '}
          · {ago(thread.createdAt)}
        </span>
        <span aria-hidden="true">·</span>
        <span className="shrink-0">{repliesLine(thread.replyCount)}</span>
        <span className="ml-auto">
          <Marks reactions={thread.reactions} />
        </span>
      </div>
    </Link>
  );
}

function FollowSpace({ workspaceId, space }: { workspaceId: string; space: Space }) {
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'spaces.follow' : 'spaces.unfollow'], {
        params: { workspaceId, spaceId: space.id },
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
      void queryClient.invalidateQueries({ queryKey: ['feed', workspaceId] });
    },
  });
  return (
    <button
      type="button"
      aria-pressed={space.following}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(!space.following)}
      title="New threads here come to your Following feed"
      className={`shrink-0 rounded-full border px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${
        space.following
          ? 'border-line text-muted hover:text-content'
          : 'border-accent/40 bg-accent/10 font-medium text-accent-soft hover:bg-accent/20'
      }`}
    >
      {space.following ? 'Following' : 'Follow'}
    </button>
  );
}

function EditSpaceButton({
  onClick,
  opener,
}: {
  onClick: () => void;
  opener: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <button
      ref={opener}
      type="button"
      onClick={onClick}
      aria-label="Edit the space"
      title="Rename it or change what it is for"
      className="shrink-0 rounded-full border border-line p-2 text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <PencilSimpleIcon aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

/** Says a space is archived, on its page or one of its threads. */
export function ArchivedNote({ what }: { what: 'space' | 'thread' }) {
  return (
    <p className="mt-5 flex items-start gap-2 rounded-xl border border-line bg-raised px-4 py-3 text-sm text-muted">
      <ArchiveIcon aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
      {what === 'space'
        ? 'This space is archived. Its threads still read and turn up in search, but nobody can start one or reply.'
        : 'This thread’s space is archived, so it takes no more replies.'}
    </p>
  );
}

function ArchiveSpace({ workspaceId, space }: { workspaceId: string; space: Space }) {
  const queryClient = useQueryClient();
  const archived = Boolean(space.archivedAt);
  const toggle = useMutation({
    mutationFn: () =>
      call(contracts[archived ? 'spaces.unarchive' : 'spaces.archive'], {
        params: { workspaceId, spaceId: space.id },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) }),
  });
  return (
    <button
      type="button"
      onClick={() => toggle.mutate()}
      disabled={toggle.isPending}
      aria-pressed={archived}
      title={
        archived
          ? 'Open it again for new threads and replies'
          : 'Keep it to read, with no new threads or replies'
      }
      className="shrink-0 rounded-full border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
    >
      {archived ? 'Open again' : 'Archive'}
    </button>
  );
}

function SpaceHeading({
  workspaceId,
  space,
  mayEdit,
}: {
  workspaceId: string;
  space: Space | undefined;
  mayEdit: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  if (space && editing) {
    return (
      <SpaceEdit
        workspaceId={workspaceId}
        space={space}
        onDone={() => {
          setEditing(false);
          requestAnimationFrame(() => opener.current?.focus());
        }}
      />
    );
  }
  return (
    <div className="mt-2 flex items-center gap-3">
      {space ? (
        <span
          aria-hidden="true"
          className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-lg font-semibold ${tileTone(space.id)}`}
        >
          {space.name.slice(0, 1).toUpperCase()}
        </span>
      ) : null}
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold tracking-tight text-content">
          {space?.name ?? 'Space'}
        </h1>
        {space?.description ? <p className="text-sm text-muted">{space.description}</p> : null}
      </div>
      {space ? (
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {mayEdit ? <EditSpaceButton onClick={() => setEditing(true)} opener={opener} /> : null}
          {mayEdit ? <ArchiveSpace workspaceId={workspaceId} space={space} /> : null}
          <FollowSpace workspaceId={workspaceId} space={space} />
        </div>
      ) : null}
    </div>
  );
}

export function SpaceView({ workspaceId, spaceId }: { workspaceId: string; spaceId: string }) {
  const { role } = useWorkspaceRole();
  const { people } = usePeople(workspaceId);
  const router = useRouter();
  // The sort lives in the address, so Unanswered can be linked to and kept on reload.
  const sort = sortFrom(useSearchParams().get('sort'));
  const setSort = (next: ThreadSort) =>
    router.replace(sortedSpaceHref(workspaceId, spaceId, next), { scroll: false });
  const page = useQuery({
    queryKey: [...spacesKey(workspaceId), spaceId, sort],
    queryFn: () =>
      call(contracts['spaces.threads'], { params: { workspaceId, spaceId }, query: { sort } }),
  });
  const space = page.data?.space;
  usePageTitle(space?.name, 'Spaces');
  const threads = page.data?.threads ?? [];
  const mayAsk = role ? can(role, 'post:create') : false;
  const mayEdit = role ? can(role, 'post:delete_any') : false;

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      <nav aria-label="Breadcrumb" className="text-xs text-faint">
        <Link href={spacesHref(workspaceId)} className="hover:text-content hover:underline">
          Spaces
        </Link>
      </nav>
      <SpaceHeading workspaceId={workspaceId} space={space} mayEdit={mayEdit} />

      {space?.archivedAt ? <ArchivedNote what="space" /> : null}
      {mayAsk && space && !space.archivedAt ? (
        <div className="mt-5">
          <ThreadComposer workspaceId={workspaceId} spaceId={spaceId} spaceName={space.name} />
        </div>
      ) : null}

      <div
        role="toolbar"
        aria-label="Sort threads"
        className="mt-5 inline-flex rounded-lg border border-line bg-raised p-0.5"
      >
        {(Object.keys(SORTS) as ThreadSort[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={sort === id}
            onClick={() => setSort(id)}
            className={`rounded-md px-3 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${sort === id ? 'bg-surface font-medium text-content shadow-sm' : 'text-muted hover:text-content'}`}
          >
            {SORTS[id]}
          </button>
        ))}
      </div>

      <ThreadList
        workspaceId={workspaceId}
        threads={threads}
        people={people}
        sort={sort}
        state={page.isError ? 'error' : page.isPending ? 'loading' : 'ready'}
      />
    </div>
  );
}

function ThreadList({
  workspaceId,
  threads,
  people,
  sort,
  state,
}: {
  workspaceId: string;
  threads: ThreadSummary[];
  people: ReadonlyMap<string, Member>;
  sort: ThreadSort;
  state: 'error' | 'loading' | 'ready';
}) {
  if (state === 'error') {
    return (
      <p role="alert" className="mt-4 text-sm text-muted">
        This space could not be loaded. It may be gone, or try again in a moment.
      </p>
    );
  }
  if (state === 'loading') {
    return (
      <ul className="mt-4 space-y-3" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <li key={i} className="h-28 animate-pulse rounded-xl border border-line bg-raised" />
        ))}
      </ul>
    );
  }
  if (threads.length === 0) {
    return (
      <p className="mt-4 rounded-xl border border-dashed border-line p-6 text-center text-sm text-muted">
        {sort === 'unanswered'
          ? 'Every question here has an answer.'
          : 'Nothing here yet. Be the first to ask or share.'}
      </p>
    );
  }
  return (
    <ul className="mt-4 space-y-3">
      {threads.map((thread) => (
        <li key={thread.id}>
          <ThreadRow
            workspaceId={workspaceId}
            thread={thread}
            author={people.get(thread.authorId)}
          />
        </li>
      ))}
    </ul>
  );
}
