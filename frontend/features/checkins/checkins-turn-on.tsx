'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { checkinKeys, turnOnSettings } from './checkin-model.ts';
import { browserZone } from './checkins-policy.tsx';

/**
 * Check ins turned on from the Check ins page itself, for whoever may set
 * them (an owner or admin): the same schedule the switch in Settings
 * starts with, on this browser's clock. Changed later in Settings.
 */
export function TurnOnCheckins({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const turnOn = useMutation({
    mutationFn: async () => {
      const { settings } = await call(contracts['checkins.settings'], { params: { workspaceId } });
      return call(contracts['checkins.setSettings'], {
        params: { workspaceId },
        body: turnOnSettings(settings, browserZone()),
      });
    },
    onSuccess: async (answer) => {
      queryClient.setQueryData(checkinKeys.settings(workspaceId), answer);
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['checkins', workspaceId] });
    },
  });
  return (
    <div className="mt-3">
      <Button size="sm" disabled={turnOn.isPending} onClick={() => turnOn.mutate()}>
        {t(turnOn.isPending ? 'checkins.turningOn' : 'checkins.turnOn')}
      </Button>
      <div aria-live="polite">
        {turnOn.error ? (
          <p className="mt-2 text-sm text-danger-soft">
            {turnOn.error instanceof ApiError ? turnOn.error.message : t('people.notChanged')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
