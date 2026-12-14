'use client';

import { can, contracts, type Role } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { ApiError, BASE_URL, call, type Member } from '../../lib/api.ts';
import { formatDateTime } from '../../lib/i18n/format.ts';
import { personHref } from '../../lib/links.ts';
import { personTitle } from '../../lib/person-title.ts';
import { popEnded, popOnPress } from '../../lib/press-pop.ts';
import { ago } from '../../lib/time.ts';
import { useCopy } from '../../lib/use-copy.ts';
import { StatusEmoji } from '../status/status-emoji.tsx';
import { StoryRing } from '../stories/story-ring.tsx';
import { feedKey, type Post, REACTION_MARKS, type Reaction } from './feed-model.ts';
import { FollowButton } from './follow-button.tsx';
import { MentionText } from './mention-text.tsx';
import { PollView } from './poll-view.tsx';
import { ReactionBar } from './reaction-bar.tsx';

/**
 * One post on the feed (Phase 2c): who and when, the words or the photo,
 * its reactions shown as who reacted (never a total), and its comments
 * behind a button, so the feed stays a list to read rather than a wall.
 */

const QUIET =
  'rounded-full border border-line px-2.5 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export function PostCard({
  workspaceId,
  post,
  people,
  me,
  role,
}: {
  workspaceId: string;
  post: Post;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  role: Role | undefined;
}) {
  const author = people.get(post.authorId);
  const name = author?.name ?? 'Someone';
  const [open, setOpen] = useState(false);
  const react = usePostReaction(workspaceId, post.id);

  return (
    <article
      id={`post-${post.id}`}
      className="rounded-xl border border-line bg-raised"
      aria-label={`Post by ${name}`}
    >
      <header className="flex items-center gap-3 px-4 pt-4">
        <StoryRing userId={post.authorId} name={name}>
          <Avatar name={name} seed={post.authorId} avatar={author?.avatar ?? null} size="md" />
        </StoryRing>
        <div className="min-w-0 flex-1 leading-tight">
          <Link
            href={personHref(workspaceId, post.authorId)}
            // Who they are on a hover, as on a name in chat: what they do, their bio, their time.
            title={personTitle(
              name,
              {
                title: author?.title,
                pronouns: author?.pronouns,
                bio: author?.bio,
                zone: author?.localTimeZone,
              },
              new Date(),
            )}
            className="rounded text-sm font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {name}
          </Link>{' '}
          <StatusEmoji status={author?.status} />
          <p className="text-xs text-faint">
            <time dateTime={post.createdAt} title={formatDateTime(post.createdAt)}>
              {ago(post.createdAt)}
            </time>
            {post.editedAt ? ' · edited' : ''}
            {post.kind === 'checkin' ? ' · weekly check-in' : ''}
          </p>
        </div>
        {me && post.authorId !== me ? (
          <FollowButton workspaceId={workspaceId} userId={post.authorId} name={name} onlyToFollow />
        ) : null}
        <CopyPostLink workspaceId={workspaceId} postId={post.id} />
        <TakeDown workspaceId={workspaceId} post={post} me={me} role={role} />
      </header>

      {post.body ? (
        <p className="whitespace-pre-wrap break-words px-4 pt-3 text-sm leading-relaxed text-content">
          <MentionText text={post.body} workspaceId={workspaceId} people={people} />
        </p>
      ) : null}
      {post.poll ? (
        <PollView
          workspaceId={workspaceId}
          postId={post.id}
          poll={post.poll}
          me={me}
          mine={post.authorId === me}
          people={people}
        />
      ) : null}
      {post.photo ? (
        <PostPhoto
          url={`${BASE_URL}${post.photo.url}`}
          width={post.photo.width}
          height={post.photo.height}
          alt={`Shared by ${name}`}
          onDoubleTap={() => {
            const celebrated = me !== null && (post.reactions.celebrate ?? []).includes(me);
            if (!celebrated) react.mutate({ reaction: 'celebrate', on: true });
          }}
        />
      ) : null}

      <footer className="flex flex-wrap items-center gap-2 px-4 py-3">
        <ReactionBar
          reactions={post.reactions}
          people={people}
          me={me}
          pending={react.isPending}
          onToggle={(reaction, on) => react.mutate({ reaction, on })}
        />
        <span className="flex-1" />
        <SaveButton workspaceId={workspaceId} post={post} />
        <button
          type="button"
          className={QUIET}
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
        >
          {post.commentCount === 0
            ? 'Comment'
            : `${post.commentCount} ${post.commentCount === 1 ? 'comment' : 'comments'}`}
        </button>
      </footer>
      {open ? (
        <Comments workspaceId={workspaceId} post={post} people={people} me={me} role={role} />
      ) : null}
    </article>
  );
}

/** Save for later, or take it off; only you see what you saved, on the feed's Saved tab. */
function SaveButton({ workspaceId, post }: { workspaceId: string; post: Post }) {
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: (save: boolean) =>
      call(contracts[save ? 'posts.save' : 'posts.unsave'], {
        params: { workspaceId, postId: post.id },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) }),
  });
  const saved = toggle.isPending ? toggle.variables === true : post.saved;
  return (
    <button
      type="button"
      aria-pressed={saved}
      disabled={toggle.isPending}
      onClick={(event) => {
        if (!saved) popOnPress(event);
        toggle.mutate(!saved);
      }}
      onAnimationEnd={popEnded}
      className={`pop relative ${QUIET} ${saved ? 'text-accent-soft' : ''}`}
    >
      <span data-pop-target="">{saved ? 'Saved' : 'Save'}</span>
    </button>
  );
}

/** Reacting to a post, or taking a reaction back; the feed is read again after. */
function usePostReaction(workspaceId: string, postId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ reaction, on }: { reaction: Reaction; on: boolean }) =>
      call(contracts[on ? 'posts.react' : 'posts.unreact'], {
        params: { workspaceId, postId, reaction },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) }),
  });
}

/** How long a first tap waits for a second before it opens the photo. */
const DOUBLE_TAP_MS = 260;

/**
 * A post's photo. One tap opens it full size; two in quick succession
 * celebrate the post instead, with a burst over the photo, as a photo feed
 * does. Enter opens it from the keyboard.
 */
function PostPhoto({
  url,
  width,
  height,
  alt,
  onDoubleTap,
}: {
  url: string;
  width: number;
  height: number;
  alt: string;
  onDoubleTap: () => void;
}) {
  const waiting = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [bursts, setBursts] = useState<number[]>([]);
  useEffect(
    () => () => {
      if (waiting.current) clearTimeout(waiting.current);
    },
    [],
  );
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        // Keyboard and middle clicks open at once; a tap waits a moment for a second.
        if (event.detail === 0 || event.button !== 0 || event.metaKey || event.ctrlKey) return;
        event.preventDefault();
        if (waiting.current) return;
        waiting.current = setTimeout(() => {
          waiting.current = null;
          window.open(url, '_blank', 'noreferrer');
        }, DOUBLE_TAP_MS);
      }}
      onDoubleClick={(event) => {
        event.preventDefault();
        if (waiting.current) clearTimeout(waiting.current);
        waiting.current = null;
        onDoubleTap();
        setBursts((all) => [...all, Date.now()]);
      }}
      className="relative mt-3 block select-none bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {/* biome-ignore lint/performance/noImgElement: members-only bytes with the session cookie */}
      <img
        src={url}
        alt={alt}
        width={width}
        height={height}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="mx-auto block h-auto max-h-[28rem] w-auto max-w-full object-contain"
      />
      {bursts.map((at) => (
        <span
          key={at}
          aria-hidden="true"
          className="tap-burst pointer-events-none absolute inset-0 grid place-items-center text-6xl"
          onAnimationEnd={() => setBursts((all) => all.filter((t) => t !== at))}
        >
          {REACTION_MARKS.celebrate}
        </span>
      ))}
    </a>
  );
}

/** Delete (yours) or take down (as an admin), asked once more first. */
function TakeDown({
  workspaceId,
  post,
  me,
  role,
}: {
  workspaceId: string;
  post: Post;
  me: string | null;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const [asked, setAsked] = useState(false);
  const mine = post.authorId === me;
  const remove = useMutation({
    mutationFn: () => call(contracts['posts.delete'], { params: { workspaceId, postId: post.id } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) }),
  });
  if (!role || !can(role, mine ? 'post:delete_own' : 'post:delete_any')) return null;
  return (
    <button
      type="button"
      className={QUIET}
      disabled={remove.isPending}
      onClick={() => (asked ? remove.mutate() : setAsked(true))}
      onBlur={() => setAsked(false)}
    >
      {asked ? (mine ? 'Delete it?' : 'Take it down?') : mine ? 'Delete' : 'Take down'}
    </button>
  );
}

function Comments({
  workspaceId,
  post,
  people,
  me,
  role,
}: {
  workspaceId: string;
  post: Post;
  people: ReadonlyMap<string, Member>;
  me: string | null;
  role: Role | undefined;
}) {
  const queryClient = useQueryClient();
  const key = ['post-comments', workspaceId, post.id] as const;
  const list = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['posts.comments'], { params: { workspaceId, postId: post.id } }),
  });
  const [body, setBody] = useState('');
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: key });
    await queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) });
  };
  const add = useMutation({
    mutationFn: () =>
      call(contracts['posts.comment'], {
        params: { workspaceId, postId: post.id },
        body: { body },
      }),
    onSuccess: async () => {
      setBody('');
      await refresh();
    },
  });
  const remove = useMutation({
    mutationFn: (commentId: string) =>
      call(contracts['posts.deleteComment'], { params: { workspaceId, commentId } }),
    onSuccess: refresh,
  });
  const mayComment = role !== undefined && can(role, 'post:comment');

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (body.trim()) add.mutate();
  }

  return (
    <div className="border-t border-line px-4 py-3">
      <ul className="space-y-3">
        {(list.data?.comments ?? []).map((comment) => {
          const by = people.get(comment.authorId);
          const own = comment.authorId === me;
          const removable =
            role !== undefined && can(role, own ? 'post:delete_own' : 'post:delete_any');
          return (
            <li key={comment.id} className="group flex gap-2.5">
              <Avatar
                name={by?.name ?? '?'}
                seed={comment.authorId}
                avatar={by?.avatar ?? null}
                size="sm"
              />
              <div className="min-w-0 flex-1">
                <p className="text-xs">
                  <span
                    className="font-medium text-content"
                    title={personTitle(
                      by?.name ?? 'Someone',
                      {
                        title: by?.title,
                        pronouns: by?.pronouns,
                        bio: by?.bio,
                        zone: by?.localTimeZone,
                      },
                      new Date(),
                    )}
                  >
                    {by?.name ?? 'Someone'}
                  </span>{' '}
                  <span className="text-faint">{ago(comment.createdAt)}</span>
                </p>
                <p className="whitespace-pre-wrap break-words text-sm text-muted">
                  <MentionText text={comment.body} workspaceId={workspaceId} people={people} />
                </p>
              </div>
              {removable ? (
                <button
                  type="button"
                  onClick={() => remove.mutate(comment.id)}
                  aria-label={`Delete comment from ${by?.name ?? 'someone'}`}
                  className="self-start rounded px-1.5 py-0.5 text-[10px] text-faint opacity-0 transition-opacity hover:text-danger-soft focus-visible:opacity-100 group-hover:opacity-100"
                >
                  Delete
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {mayComment ? (
        <form onSubmit={onSubmit} className="mt-3 flex gap-2">
          <label className="sr-only" htmlFor={`comment-${post.id}`}>
            Comment
          </label>
          <input
            id={`comment-${post.id}`}
            name="comment"
            autoComplete="off"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={1000}
            placeholder="Write a comment…"
            className="min-w-0 flex-1 rounded-md border border-line bg-surface px-3 py-1.5 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none"
          />
          <button
            type="submit"
            disabled={!body.trim() || add.isPending}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            {add.isPending ? 'Sending…' : 'Send'}
          </button>
        </form>
      ) : null}
      <div aria-live="polite">
        {add.error ? (
          <p className="mt-2 text-xs text-danger-soft">
            {add.error instanceof ApiError ? add.error.message : 'That did not send.'}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** A link to this post: it opens the feed at the post, for anyone in the workspace. */
function CopyPostLink({ workspaceId, postId }: { workspaceId: string; postId: string }) {
  const { said, copy } = useCopy();
  return (
    <button
      type="button"
      onClick={() =>
        void copy(`${window.location.origin}/workspaces/${workspaceId}/feed#post-${postId}`)
      }
      className="shrink-0 rounded px-1.5 py-0.5 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <span aria-live="polite">
        {said === 'copied' ? 'Copied' : said === 'failed' ? 'Could not copy' : 'Copy link'}
      </span>
    </button>
  );
}
