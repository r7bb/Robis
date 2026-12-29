'use client';

import { contracts, socialExtrasOn } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { feedKey } from '../feed/feed-model.ts';
import { storiesKey } from '../stories/story-model.ts';

/**
 * An owner's switch (X6): the Social extras pack, stories, a picture a day
 * (sometimes as a meme) and Different shots, on or off together. Off hides
 * them and refuses new ones; nothing is deleted. New workspaces start with
 * it off; one made before the pack reads as on until an owner says.
 */
export function SocialExtrasPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['workspaces.setSocialExtras'], {
        params: { workspaceId },
        body: { enabled },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) });
      await queryClient.invalidateQueries({ queryKey: feedKey(workspaceId) });
    },
  });
  const enabled = socialExtrasOn(workspace.data?.workspace.socialExtras);

  return (
    <section
      aria-labelledby="social-extras-policy"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="social-extras-policy" className="text-sm font-medium text-content">
            {t('policy.socialExtrasTitle')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {enabled ? t('policy.socialExtrasOn') : t('policy.socialExtrasOff')}
          </p>
        </div>
        <Switch
          checked={enabled}
          onChange={(next) => set.mutate(next)}
          disabled={!workspace.data || set.isPending}
          labelledBy="social-extras-policy"
        />
      </div>
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : t('people.notChanged')}
          </p>
        ) : null}
      </div>
    </section>
  );
}
