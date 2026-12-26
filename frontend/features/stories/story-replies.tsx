'use client';

import { contracts, STORY_REPLY_MAX_LENGTH } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiError, call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { factsOf, personTitle } from '../../lib/person-title.ts';
import { ago } from '../../lib/time.ts';
import { type Story, storiesKey } from './story-model.ts';

/**
 * Replies to a story (see story_replies in the schema): a word to its
 * author, seen by the two of you alone, gone with the story. Under someone
 * else's story, a box to write one; under your own, who replied and what.
 */
export function StoryReplies({
  workspaceId,
  story,
  mine,
  people,
  onWriting,
}: {
  workspaceId: string;
  story: Story;
  mine: boolean;
  people: ReadonlyMap<string, Member>;
  /** Writing holds the story still, so it does not move on mid-sentence. */
  onWriting: (writing: boolean) => void;
}) {
  if (mine) return <RepliesToMe story={story} people={people} />;
  return <ReplyBox workspaceId={workspaceId} story={story} onWriting={onWriting} />;
}

function ReplyBox({
  workspaceId,
  story,
  onWriting,
}: {
  workspaceId: string;
  story: Story;
  onWriting: (writing: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const [draft, setDraft] = useState('');
  const sent = story.replies?.length ?? 0;
  const send = useMutation({
    mutationFn: (body: string) =>
      call(contracts['stories.reply'], {
        params: { workspaceId, storyId: story.id },
        body: { body },
      }),
    onSuccess: () => {
      setDraft('');
      return queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) });
    },
  });
  return (
    <form
      className="relative z-30 flex items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.trim()) send.mutate(draft.trim());
      }}
    >
      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onFocus={() => onWriting(true)}
        onBlur={() => onWriting(false)}
        maxLength={STORY_REPLY_MAX_LENGTH}
        placeholder={t(sent > 0 ? 'story.replyAgain' : 'story.replyPlaceholder')}
        aria-label={t('story.replyLabel')}
        className="min-w-0 flex-1 rounded-full border border-white/25 bg-black/30 px-3.5 py-1.5 text-sm text-white placeholder:text-white/55 backdrop-blur-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      />
      <button
        type="submit"
        disabled={!draft.trim() || send.isPending}
        className="rounded-full bg-white/90 px-3 py-1.5 text-xs font-semibold text-black transition-[opacity,transform] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-40"
      >
        {t(send.isPending ? 'story.sending' : 'story.send')}
      </button>
      <p aria-live="polite" className="sr-only">
        {send.isSuccess ? t('story.replySent') : ''}
      </p>
      {send.isError ? (
        <p role="alert" className="absolute -top-6 left-2 text-xs text-white">
          {send.error instanceof ApiError ? send.error.message : t('story.sendFailed')}
        </p>
      ) : send.isSuccess && !draft ? (
        <p className="absolute -top-6 left-2 text-xs text-white/80">{t('story.sentToThem')}</p>
      ) : null}
    </form>
  );
}

/** Your own story's replies: how many, opened into a list with who said what. */
function RepliesToMe({ story, people }: { story: Story; people: ReadonlyMap<string, Member> }) {
  const { t, plural, locale } = useT();
  const [open, setOpen] = useState(false);
  const replies = story.replies ?? [];
  if (replies.length === 0) return null;
  return (
    <div className="relative z-30">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className="rounded-full bg-black/30 px-3 py-1 text-xs text-white/90 backdrop-blur-sm transition-colors hover:bg-black/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
      >
        {plural('story.replies', replies.length)}
      </button>
      {open ? (
        <ul className="mt-2 max-h-48 space-y-1.5 overflow-y-auto rounded-xl bg-black/55 p-3 text-left backdrop-blur-md">
          {replies.map((reply) => (
            <li key={reply.id} className="text-sm text-white">
              <span
                className="font-medium"
                title={personTitle(
                  people.get(reply.userId)?.name ?? t('story.someone'),
                  factsOf(people.get(reply.userId)),
                  new Date(),
                  locale,
                )}
              >
                {people.get(reply.userId)?.name ?? t('story.someone')}
              </span>
              <span className="text-white/60"> · {ago(reply.createdAt)}</span>
              <p className="break-words text-white/90">{reply.body}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
