'use client';

import { contracts, STORY_REACTIONS, type StoryReaction } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { call, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { popEnded, popOnPress } from '../../lib/press-pop.ts';
import { type Story, storiesKey } from './story-model.ts';

/** Each reaction's mark and name, drawn here; the API knows them by name. */
const STORY_REACTION_FACES: Record<StoryReaction, { mark: string; name: MessageKey }> = {
  love: { mark: '❤️', name: 'story.reaction.love' },
  fire: { mark: '🔥', name: 'story.reaction.fire' },
  laugh: { mark: '😂', name: 'story.reaction.laugh' },
  wow: { mark: '😮', name: 'story.reaction.wow' },
  clap: { mark: '👏', name: 'story.reaction.clap' },
  sad: { mark: '😢', name: 'story.reaction.sad' },
};

/** Names shown before "and N more". */
const NAMES_SHOWN = 3;

/**
 * Under someone else's story: six quick reactions, yours marked; pressing
 * yours again takes it back. Under your own: who reacted, with what. Only
 * the story's author sees who reacted (the API sends nobody else theirs).
 */
export function StoryReactions({
  workspaceId,
  story,
  me,
  mine,
  people,
}: {
  workspaceId: string;
  story: Story;
  me: string | null;
  mine: boolean;
  people: ReadonlyMap<string, Member>;
}) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const reactions = story.reactions ?? [];
  const current = reactions.find((r) => r.userId === me)?.reaction ?? null;
  const set = useMutation({
    mutationFn: (reaction: StoryReaction | null) =>
      reaction
        ? call(contracts['stories.react'], {
            params: { workspaceId, storyId: story.id },
            body: { reaction },
          })
        : call(contracts['stories.unreact'], { params: { workspaceId, storyId: story.id } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) }),
  });

  if (mine) {
    if (reactions.length === 0) {
      return <p className="text-xs text-white/60">{t('story.noReactions')}</p>;
    }
    const named = reactions
      .slice(0, NAMES_SHOWN)
      .map(
        (r) =>
          `${STORY_REACTION_FACES[r.reaction].mark} ${people.get(r.userId)?.name ?? t('story.someoneLower')}`,
      )
      .join(' · ');
    const more = reactions.length - NAMES_SHOWN;
    return (
      <p className="truncate text-xs text-white/85" title={named}>
        {named}
        {more > 0 ? t('story.andMore', { count: more }) : ''}
      </p>
    );
  }

  return (
    <fieldset className="relative z-30 flex gap-0.5">
      <legend className="sr-only">{t('story.react')}</legend>
      {STORY_REACTIONS.map((reaction) => {
        const chosen = current === reaction;
        return (
          <button
            key={reaction}
            type="button"
            aria-pressed={chosen}
            aria-label={t(STORY_REACTION_FACES[reaction].name)}
            title={t(STORY_REACTION_FACES[reaction].name)}
            disabled={set.isPending}
            onClick={(event) => {
              if (!chosen) popOnPress(event);
              set.mutate(chosen ? null : reaction);
            }}
            onAnimationEnd={popEnded}
            className={`pop relative grid h-8 w-8 place-items-center rounded-full text-lg transition-[background-color,transform] active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 ${
              chosen ? 'bg-white/25' : 'hover:bg-white/15'
            }`}
          >
            <span aria-hidden="true" data-pop-target="">
              {STORY_REACTION_FACES[reaction].mark}
            </span>
          </button>
        );
      })}
    </fieldset>
  );
}
