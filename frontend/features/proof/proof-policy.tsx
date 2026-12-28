'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { workspaceQuery } from '../../lib/workspace-query.ts';

/**
 * An admin's switch: whether members may publish proof of work pages,
 * which name this workspace in public. Off takes every page here down at
 * once; files people already downloaded stay checkable.
 */
export function ProofPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const workspace = useQuery(workspaceQuery(workspaceId));
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      call(contracts['workspaces.setProofPagesEnabled'], {
        params: { workspaceId },
        body: { enabled },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['proof', workspaceId] });
    },
  });
  const enabled = workspace.data?.workspace.proofPagesEnabled ?? true;

  return (
    <section aria-labelledby="proof-policy" className="rounded-lg border border-line bg-raised p-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="proof-policy" className="text-sm font-medium text-content">
            {t('policy.proofTitle')}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {enabled ? t('policy.proofOn') : t('policy.proofOff')}
          </p>
        </div>
        <Switch
          checked={enabled}
          onChange={(next) => set.mutate(next)}
          disabled={!workspace.data || set.isPending}
          labelledBy="proof-policy"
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
