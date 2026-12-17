'use client';

import { contracts } from '@robis/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { type KeyboardEvent, useState } from 'react';
import { ApiError, call } from '../../lib/api.ts';
import { threadHref } from '../../lib/links.ts';
import { useDebounced } from '../../lib/use-debounced.ts';
import { SolvedChip } from './solved-chip.tsx';
import { spacesKey, threadKey } from './spaces-model.ts';

/**
 * A thread asked before: the note that sends readers to the first one,
 * and, for whoever asked or an admin, the finder that marks it so. The
 * finder starts from threads sharing this one's words, as Asked before?
 * does while a question is typed.
 */

/** How long typing rests before the finder looks again. */
const SEARCH_PAUSE_MS = 300;
/** Shorter than this, words are too few to compare. */
const WORDS_MIN = 3;

const QUIET =
  'rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

function useRefresh(workspaceId: string, threadId: string) {
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: threadKey(workspaceId, threadId) });
    void queryClient.invalidateQueries({ queryKey: spacesKey(workspaceId) });
  };
}

/** Under a duplicate: where the question was asked first, and whether it is answered there. */
export function DuplicateNote({
  workspaceId,
  threadId,
  first,
  mayMark,
}: {
  workspaceId: string;
  threadId: string;
  first: { id: string; title: string; solved: boolean };
  mayMark: boolean;
}) {
  const refresh = useRefresh(workspaceId, threadId);
  const unmark = useMutation({
    mutationFn: () =>
      call(contracts['spaces.unmarkDuplicate'], { params: { workspaceId, threadId } }),
    onSuccess: refresh,
  });
  return (
    <aside aria-label="Asked before" className="mt-4 rounded-xl border border-line bg-surface p-4">
      <p className="text-xs font-medium text-muted">This was asked before. Replies go there.</p>
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <Link
          href={threadHref(workspaceId, first.id)}
          className="min-w-0 text-sm font-medium text-content hover:text-accent-soft hover:underline"
        >
          {first.title}
        </Link>
        {first.solved ? <SolvedChip /> : null}
        {mayMark ? (
          <button
            type="button"
            onClick={() => unmark.mutate()}
            disabled={unmark.isPending}
            className={`${QUIET} ml-auto`}
          >
            Not the same question
          </button>
        ) : null}
      </div>
      {unmark.error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-soft">
          {unmark.error.message}
        </p>
      ) : null}
    </aside>
  );
}

function useCandidates(workspaceId: string, threadId: string, words: string) {
  const query = useDebounced(words.trim(), SEARCH_PAUSE_MS);
  const similar = useQuery({
    queryKey: ['similar-threads', workspaceId, query],
    queryFn: () =>
      call(contracts['spaces.similar'], { params: { workspaceId }, query: { q: query } }),
    enabled: query.length >= WORDS_MIN,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });
  const threads = (similar.data?.threads ?? []).filter((thread) => thread.id !== threadId);
  return { query, threads, looking: similar.isFetching };
}

/** Whoever asked, or an admin, points this thread at the one that asked it first. */
export function MarkDuplicate({
  workspaceId,
  threadId,
  title,
  onClose,
}: {
  workspaceId: string;
  threadId: string;
  title: string;
  onClose: () => void;
}) {
  const refresh = useRefresh(workspaceId, threadId);
  const [words, setWords] = useState(title);
  const { query, threads, looking } = useCandidates(workspaceId, threadId, words);
  const mark = useMutation({
    mutationFn: (of: string) =>
      call(contracts['spaces.markDuplicate'], { params: { workspaceId, threadId }, body: { of } }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });
  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    }
  }
  const empty = query.length >= WORDS_MIN && threads.length === 0 && !looking;
  return (
    <section aria-label="Mark as asked before" className="mt-4 rounded-xl border border-line p-4">
      <label className="block text-xs font-medium text-muted">
        Which thread asked this first?
        <input
          // biome-ignore lint/a11y/noAutofocus: opened on purpose by Asked before?
          autoFocus
          type="search"
          value={words}
          onChange={(event) => setWords(event.target.value)}
          onKeyDown={keys}
          className="mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        />
      </label>
      {threads.length > 0 ? (
        <ul aria-label="Threads sharing these words" className="mt-2 space-y-0.5">
          {threads.map((thread) => (
            <li key={thread.id}>
              <button
                type="button"
                disabled={mark.isPending}
                onClick={() => mark.mutate(thread.id)}
                className="flex w-full items-baseline gap-2 rounded-lg px-2.5 py-2 text-left text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
              >
                <span className="min-w-0 truncate">{thread.title}</span>
                <span className="ml-auto shrink-0 text-xs text-faint">
                  {thread.solved
                    ? 'Solved'
                    : `${thread.replyCount} ${thread.replyCount === 1 ? 'reply' : 'replies'}`}
                  {' in '}
                  {thread.spaceName}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        <p className="text-xs text-faint" aria-live="polite">
          {empty
            ? 'No thread shares two of these words. Try others.'
            : 'Pick the first thread; this one then points there and takes no new replies.'}
        </p>
        <button type="button" onClick={onClose} className={`${QUIET} ml-auto`}>
          Cancel
        </button>
      </div>
      {mark.error ? (
        <p role="alert" className="mt-1.5 text-xs text-danger-soft">
          {mark.error instanceof ApiError ? mark.error.message : 'That did not work. Try again.'}
        </p>
      ) : null}
    </section>
  );
}
