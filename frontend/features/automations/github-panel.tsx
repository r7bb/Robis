'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * GitHub pull requests on issues (C7), for admins: connect, copy the
 * address and secret into the repository's webhook settings, and choose
 * whether a merge moves the issue to done. A new secret replaces the old.
 */

/** The server's reason, or a plain one in the reader's language. */
const messageOf = (error: unknown, fallback: string) =>
  error instanceof ApiError ? error.message : fallback;

export function GitHubPanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const client = useQueryClient();
  const key = ['github', workspaceId];
  const link = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['github.link'], { params: { workspaceId } }),
  });
  const [moveToDone, setMoveToDone] = useState(true);
  const [secret, setSecret] = useState<string | null>(null);
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const connect = useMutation({
    onMutate: () => setSecret(null),
    mutationFn: (choice: boolean) =>
      call(contracts['github.connect'], { params: { workspaceId }, body: { moveToDone: choice } }),
    onSuccess: (made) => {
      setSecret(made.secret);
      void refresh();
    },
  });
  const update = useMutation({
    mutationFn: (choice: boolean) =>
      call(contracts['github.update'], { params: { workspaceId }, body: { moveToDone: choice } }),
    onSuccess: refresh,
  });
  const disconnect = useMutation({
    mutationFn: () => call(contracts['github.disconnect'], { params: { workspaceId } }),
    onSuccess: () => {
      setSecret(null);
      void refresh();
    },
  });
  const current = link.data?.link ?? null;
  const error = link.error ?? connect.error ?? update.error ?? disconnect.error;
  const address = current ? `${window.location.origin}${current.webhookPath}` : '';

  return (
    <section aria-labelledby="github-heading" className="space-y-4">
      <div>
        <h2 id="github-heading" className="text-sm font-semibold text-content">
          GitHub
        </h2>
        <p className="mt-1 max-w-[65ch] text-xs leading-relaxed text-faint">{t('github.lead')}</p>
      </div>
      {error ? <InlineError>{messageOf(error, t('automations.failed'))}</InlineError> : null}

      {current ? (
        <div className="space-y-3 rounded-xl border border-line p-4 text-sm">
          <p className="text-content">{t('github.where')}</p>
          <code className="block break-all font-mono text-xs text-content">{address}</code>
          <p className="text-xs text-muted">{t('github.settings')}</p>
          <label className="flex items-center gap-2 text-content">
            <input
              type="checkbox"
              checked={current.moveToDone}
              disabled={update.isPending}
              onChange={(e) => update.mutate(e.target.checked)}
            />
            {t('github.moveToDone')}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => connect.mutate(current.moveToDone)}>
              {t('github.newSecret')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => disconnect.mutate()}>
              {t('github.disconnect')}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-line p-4 text-sm">
          <label className="flex items-center gap-2 text-content">
            <input
              type="checkbox"
              checked={moveToDone}
              onChange={(e) => setMoveToDone(e.target.checked)}
            />
            {t('github.moveToDone')}
          </label>
          <Button
            variant="primary"
            disabled={connect.isPending}
            onClick={() => connect.mutate(moveToDone)}
          >
            {connect.isPending ? t('github.connecting') : t('github.connect')}
          </Button>
        </div>
      )}

      <div
        role="status"
        className={
          secret ? 'rounded-md border border-accent-soft/40 bg-accent/10 p-3 text-xs' : 'sr-only'
        }
      >
        {secret ? (
          <>
            <p className="text-content">{t('github.secretOnce')}</p>
            <code className="mt-1 block break-all font-mono text-content">{secret}</code>
          </>
        ) : null}
      </div>
    </section>
  );
}
