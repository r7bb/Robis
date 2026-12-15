'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { directKeys } from './direct-model.ts';
import { DirectRetention } from './direct-retention.tsx';

/**
 * An owner's switch: whether people here may write to each other directly.
 * Off until turned on. The words say what it means for admins, plainly,
 * so the choice is made knowing it: nobody but the people in a
 * conversation reads it in the app, the owner included.
 */
export function DirectPolicy({ workspaceId }: { workspaceId: string }) {
  const queryClient = useQueryClient();
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['workspaces.setDirectMessagesEnabled'], {
        params: { workspaceId },
        body: { enabled },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
    },
  });
  const enabled = workspace.data?.workspace.directMessagesEnabled ?? false;

  return (
    <section
      aria-labelledby="direct-policy"
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="direct-policy" className="text-sm font-medium text-content">
            Direct messages
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            {enabled
              ? 'On: members can write to one another privately. Only the people in a conversation read it here; admins and owners cannot, and it is left out of exports. Someone in it can report a message to the admins.'
              : 'Off. Turn it on to let members write to one another privately. Admins and owners will not be able to read those conversations, so leave it off if your team needs every conversation on record.'}
          </p>
        </div>
        <Switch
          checked={enabled}
          onChange={(next) => set.mutate(next)}
          disabled={!workspace.data || set.isPending}
          labelledBy="direct-policy"
        />
      </div>
      <DirectRetention
        workspaceId={workspaceId}
        days={workspace.data?.workspace.directRetentionDays ?? null}
        disabled={!workspace.data}
      />
      <div aria-live="polite">
        {set.error ? (
          <p className="mt-3 text-sm text-danger-soft">
            {set.error instanceof ApiError ? set.error.message : 'That did not change.'}
          </p>
        ) : null}
      </div>
    </section>
  );
}
