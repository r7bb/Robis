'use client';

import { contracts, SEND_BACK_REASON_MAX } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useId, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ago } from '../../lib/time.ts';

const FIELD =
  'block w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-base text-content placeholder:text-faint focus:border-accent-soft focus:outline-none sm:text-sm';

/**
 * On an issue moved to Done on a board that asks for approval: it waits in
 * review, says who moved it and who approves, and gives its approvers
 * Approve (to Done) and Send back (to In progress, with a reason, posted
 * as a comment). Whoever did the work sees no Approve unless they are the
 * only approver. Shown only while it waits.
 */
export function AwaitingApproval({
  workspaceId,
  issueId,
  askedAt,
}: {
  workspaceId: string;
  issueId: string;
  /** When it began to wait, as the issue says: asked again, it is read again. */
  askedAt: string;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const reasonId = useId();
  const [sending, setSending] = useState(false);
  const [reason, setReason] = useState('');
  const key = ['approval', workspaceId, issueId, askedAt] as const;
  const approval = useQuery({
    queryKey: key,
    queryFn: () => call(contracts['approvals.get'], { params: { workspaceId, issueId } }),
  });
  const settle = (answer: NonNullable<typeof approval.data>) => {
    client.setQueryData(key, answer);
    setSending(false);
    setReason('');
    void client.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    void client.invalidateQueries({ queryKey: ['comments', workspaceId, issueId] });
  };
  const approve = useMutation({
    mutationFn: () => call(contracts['approvals.approve'], { params: { workspaceId, issueId } }),
    onSuccess: settle,
  });
  const sendBack = useMutation({
    mutationFn: () =>
      call(contracts['approvals.sendBack'], {
        params: { workspaceId, issueId },
        body: { reason: reason.trim() },
      }),
    onSuccess: settle,
  });
  const state = approval.data;
  if (!state?.awaiting) return null;
  const busy = approve.isPending || sendBack.isPending;
  const failed = approve.isError || sendBack.isError;
  const names = state.approvers.map((person) => person.name).join(', ');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim() && !busy) sendBack.mutate();
  };

  return (
    <section
      aria-label={t('approval.waiting')}
      className="mt-4 rounded-lg border border-accent-soft/30 bg-accent/5 px-3 py-2.5 sm:px-4"
    >
      <p className="text-sm font-medium text-content">{t('approval.waiting')}</p>
      <p className="mt-0.5 text-xs text-muted">
        {state.askedByName
          ? t('approval.movedBy', { name: state.askedByName })
          : t('approval.moved')}
        {state.askedAt ? ` · ${ago(state.askedAt)}` : ''}
      </p>
      {names ? (
        <p className="mt-0.5 text-xs text-faint">{t('approval.approvers', { names })}</p>
      ) : null}
      {sending ? (
        <form onSubmit={submit} className="mt-2 space-y-1.5">
          <label htmlFor={reasonId} className="text-xs text-muted">
            {t('approval.reasonLabel')}
          </label>
          <textarea
            id={reasonId}
            // biome-ignore lint/a11y/noAutofocus: opened by pressing Send back, so the reason is where the hand already is.
            autoFocus
            rows={3}
            required
            value={reason}
            maxLength={SEND_BACK_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('approval.reasonPlaceholder')}
            className={FIELD}
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <Button type="submit" size="sm" disabled={busy || !reason.trim()}>
              {sendBack.isPending ? t('approval.sendingBack') : t('approval.sendBack')}
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSending(false)}>
              {t('approval.cancel')}
            </Button>
          </div>
        </form>
      ) : state.canApprove || state.canSendBack ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {state.canApprove ? (
            <Button size="sm" variant="primary" disabled={busy} onClick={() => approve.mutate()}>
              {approve.isPending ? t('approval.approving') : t('approval.approve')}
            </Button>
          ) : null}
          {state.canSendBack ? (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSending(true)}>
              {t('approval.sendBack')}
            </Button>
          ) : null}
          {state.canSendBack && !state.canApprove ? (
            <span className="text-xs text-faint">{t('approval.notYours')}</span>
          ) : null}
        </div>
      ) : null}
      {failed ? <InlineError>{t('approval.notDone')}</InlineError> : null}
    </section>
  );
}
