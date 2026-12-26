'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { CSSProperties } from 'react';
import { call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { popEnded, popOnPress } from '../../lib/press-pop.ts';
import { feedKey, type Post } from './feed-model.ts';

type Poll = NonNullable<Post['poll']>;

/** "Sam, Alex, Kim and 3 more": who chose an answer, for its tooltip. */
function whoChose(
  voters: readonly string[],
  people: ReadonlyMap<string, Member>,
  t: ReturnType<typeof useT>['t'],
): string {
  const names = voters.slice(0, 3).map((id) => people.get(id)?.name ?? t('reacted.someone'));
  const rest = voters.length - names.length;
  return rest > 0
    ? t('poll.more', { names: names.join(', '), count: String(rest) })
    : names.join(', ');
}

/**
 * A post's poll. Before you vote, its answers are buttons; once you have
 * (or if it is yours), each shows its share as a bar that grows into place,
 * yours marked, and you can change your vote or take it back. Who chose
 * what is shown on hover, as the feed's reactions show who reacted.
 */
export function PollView({
  workspaceId,
  postId,
  poll,
  me,
  mine,
  people,
}: {
  workspaceId: string;
  postId: string;
  poll: Poll;
  me: string | null;
  mine: boolean;
  people: ReadonlyMap<string, Member>;
}) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const myVote = poll.options.find((option) => me !== null && option.voters.includes(me))?.id;
  const total = poll.options.reduce((sum, option) => sum + option.voters.length, 0);
  const showing = myVote !== undefined || mine;
  const vote = useMutation({
    mutationFn: (optionId: string | null) =>
      optionId
        ? call(contracts['posts.vote'], { params: { workspaceId, postId }, body: { optionId } })
        : call(contracts['posts.unvote'], { params: { workspaceId, postId } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) }),
  });

  return (
    <div className="space-y-2 px-4 pt-3">
      <fieldset className="space-y-1.5">
        <legend className="sr-only">{t('poll.vote')}</legend>
        {poll.options.map((option) => {
          const chosen = option.id === myVote;
          const share = total === 0 ? 0 : option.voters.length / total;
          const percent = Math.round(share * 100);
          return (
            <button
              key={option.id}
              type="button"
              aria-pressed={chosen}
              disabled={vote.isPending}
              title={option.voters.length > 0 ? whoChose(option.voters, people, t) : undefined}
              onClick={(event) => {
                if (chosen) return;
                popOnPress(event);
                vote.mutate(option.id);
              }}
              onAnimationEnd={popEnded}
              className={`pop relative flex w-full items-center gap-2 overflow-hidden rounded-lg border px-3 py-2 text-left text-sm transition-[border-color,background-color,transform] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-80 ${
                chosen
                  ? 'border-accent-soft/70 text-content'
                  : 'border-line text-content hover:border-accent-soft/50 hover:bg-content/5'
              }`}
            >
              {showing ? (
                <span
                  aria-hidden="true"
                  style={{ '--share': share } as CSSProperties}
                  className={`poll-bar absolute inset-y-0 left-0 w-full ${chosen ? 'bg-accent/25' : 'bg-content/[0.07]'}`}
                />
              ) : null}
              <span data-pop-target="" className="relative min-w-0 flex-1 truncate">
                {option.label}
              </span>
              {showing ? (
                <span className="relative font-mono text-xs tabular-nums text-muted">
                  {percent}%
                  <span className="sr-only">, {plural('poll.votes', option.voters.length)}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </fieldset>
      <p className="flex items-center gap-2 text-xs text-faint">
        {plural('poll.votes', total)}
        {myVote ? (
          <button
            type="button"
            onClick={() => vote.mutate(null)}
            disabled={vote.isPending}
            className="text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('poll.takeBack')}
          </button>
        ) : showing ? null : (
          <span>{t('poll.voteToSee')}</span>
        )}
      </p>
    </div>
  );
}
