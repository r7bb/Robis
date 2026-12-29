'use client';

import { contracts, socialExtrasOn } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { storiesKey } from './story-model.ts';

/**
 * An owner's switch (B2): whether this workspace has stories at all. Off
 * hides the ones there are and refuses new ones; they still go at their 24
 * hours, so turning it back on within the day shows what was there.
 */
export function StoriesPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['workspaces.setStoriesEnabled'], {
        params: { workspaceId },
        body: { enabled },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: storiesKey(workspaceId) });
    },
  });
  const enabled = workspace.data?.workspace.storiesEnabled ?? true;
  // Stories are a Social extra (X6): with the pack off, their own switch waits.
  const packOn = socialExtrasOn(workspace.data?.workspace.socialExtras);

  return (
    <section
      aria-labelledby="stories-policy"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="stories-policy" className="text-sm font-medium text-content">
            {t('policy.storiesTitle')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {!packOn
              ? t('policy.storiesInPack')
              : enabled
                ? t('policy.storiesOn')
                : t('policy.storiesOff')}
          </p>
        </div>
        <Switch
          checked={enabled && packOn}
          onChange={(next) => set.mutate(next)}
          disabled={!workspace.data || set.isPending || !packOn}
          labelledBy="stories-policy"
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
