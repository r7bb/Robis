'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call, invitedLabel, type SentInvitation } from '../lib/api.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { RoleBadge } from './ui/primitives.tsx';

/**
 * Invitations this workspace has sent and nobody has answered, for the
 * people who may invite. Each can be withdrawn; the server refuses anyone
 * else, so this only appears when it would work.
 *
 * `focusAfter` is the id of the members heading, where focus goes when a
 * withdrawn row, or the whole list, disappears.
 */
export function SentInvitations({
  workspaceId,
  focusAfter,
}: {
  workspaceId: string;
  focusAfter: string;
}) {
  const { t, locale } = useT();
  const queryClient = useQueryClient();
  const key = ['invitations', workspaceId] as const;
  const [said, setSaid] = useState('');

  const invitations = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['invitations.sent'], { params: { workspaceId } }),
  });

  const withdraw = useMutation({
    mutationFn: (invitation: SentInvitation) =>
      call(contracts['invitations.withdraw'], {
        params: { workspaceId, invitationId: invitation.id },
      }),
    onSuccess: (_, invitation) => {
      setSaid(t('people.withdrew', { who: invitedLabel(invitation) }));
      document.getElementById(focusAfter)?.focus();
    },
    // Answered or withdrawn elsewhere in the meantime: drop it either way.
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });

  const pending = invitations.data?.invitations ?? [];

  return (
    <>
      <p role="status" className="sr-only">
        {said}
      </p>

      {invitations.isError && (
        <p role="alert" className="mt-4 text-sm text-danger-soft">
          {t('people.invitesFailed')} {(invitations.error as Error).message}
        </p>
      )}

      {pending.length > 0 && (
        <div className="mt-6">
          <h3 className="text-xs font-medium text-muted">{t('people.waiting')}</h3>
          <ul className="mt-2 divide-y divide-line rounded-lg border border-dashed border-line">
            {pending.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
              >
                <span className="text-sm text-muted">
                  {invitation.name ?? invitation.email}
                  {invitation.username ? (
                    <span className="ml-2 text-xs text-faint">@{invitation.username}</span>
                  ) : null}
                </span>
                <span className="flex items-center gap-3">
                  <RoleBadge role={invitation.role} locale={locale} />
                  <button
                    type="button"
                    onClick={() => withdraw.mutate(invitation)}
                    disabled={withdraw.isPending}
                    aria-label={t('people.withdrawLabel', { who: invitedLabel(invitation) })}
                    className="text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                  >
                    {t('people.withdraw')}
                  </button>
                </span>
              </li>
            ))}
          </ul>
          {withdraw.isError && (
            <p role="alert" className="mt-2 text-sm text-danger-soft">
              {(withdraw.error as Error).message}
            </p>
          )}
        </div>
      )}
    </>
  );
}
