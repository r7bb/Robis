'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Switch } from '../../components/ui/switch.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { assistKey, useAssist } from './use-assist.ts';

/**
 * An admin's switch for assistance (D3): summaries, draft agendas and issue
 * drafts from the optional language-model provider. Off by default. Saying
 * plainly what turning it on sends, and that the server needs a key too.
 */
export function AssistPolicy({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const { enabled, keyed, loaded } = useAssist(workspaceId);
  const set = useMutation({
    mutationFn: (next: boolean) =>
      call(contracts['assist.configure'], { params: { workspaceId }, body: { enabled: next } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: assistKey(workspaceId) }),
  });

  return (
    <section
      aria-labelledby="assist-policy"
      className="rounded-lg border border-line bg-raised p-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="assist-policy" className="text-sm font-medium text-content">
            {t('policy.assistTitle')}
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            {enabled ? t('policy.assistOn') : t('policy.assistOff')}
          </p>
          {!keyed && loaded ? (
            <p className="mt-2 text-xs text-faint">{t('policy.assistNoKey')}</p>
          ) : null}
        </div>
        <Switch
          checked={enabled}
          onChange={(next) => set.mutate(next)}
          disabled={!loaded || set.isPending}
          labelledBy="assist-policy"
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
