'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { popEnded, popOnPress } from '../../lib/press-pop.ts';
import { highlightsKey, type Story, storiesKey } from './story-model.ts';

/**
 * Keep your story on your profile past its day, as a highlight, or stop
 * keeping it. Its replies and reactions still go at the end of the day.
 */
export function KeepButton({ workspaceId, story }: { workspaceId: string; story: Story }) {
  const queryClient = useQueryClient();
  const { t } = useT();
  const keep = useMutation({
    mutationFn: (on: boolean) =>
      call(contracts[on ? 'stories.highlight' : 'stories.unhighlight'], {
        params: { workspaceId, storyId: story.id },
      }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) }),
        queryClient.invalidateQueries({ queryKey: highlightsKey(workspaceId, story.authorId) }),
      ]),
  });
  const kept = keep.isPending ? keep.variables === true : story.highlighted;
  return (
    <span className="relative">
      <button
        type="button"
        aria-pressed={kept}
        disabled={keep.isPending}
        title={t(kept ? 'story.keptTitle' : 'story.keepTitle')}
        onClick={(event) => {
          if (!kept) popOnPress(event);
          keep.mutate(!kept);
        }}
        onAnimationEnd={popEnded}
        className={`pop relative z-30 rounded-full px-3 py-1.5 text-xs transition-colors hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:opacity-50 ${
          kept ? 'text-white' : 'text-white/85'
        }`}
      >
        <span data-pop-target="">{t(kept ? 'story.kept' : 'story.keep')}</span>
      </button>
      {keep.isError ? (
        <span
          role="alert"
          className="absolute right-0 top-full mt-1 w-56 rounded-md bg-black/70 px-2 py-1 text-xs text-white"
        >
          {keep.error instanceof ApiError ? keep.error.message : t('story.failedTryAgain')}
        </span>
      ) : null}
    </span>
  );
}
