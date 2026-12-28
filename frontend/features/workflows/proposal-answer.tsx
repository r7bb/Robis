'use client';

import { contracts, PROPOSAL_REASON_MAX, type Proposal } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Button, InlineError } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { Vars } from '../../lib/i18n/translate.ts';
import { PROPOSALS_MINE_KEY } from './use-proposals-mine.ts';

/**
 * Answering an agent's proposal (agent workflows): Approve makes the change
 * as you, with the agent named as delegate; Decline changes nothing and
 * may say why. Shown under a proposal's inbox entry and on its issue.
 */

const FIELD =
  'min-w-0 flex-1 rounded-md border border-line bg-surface px-2.5 py-1 text-xs text-content placeholder:text-faint focus:border-accent-soft focus:outline-none';

type Translate = (key: MessageKey, vars?: Vars) => string;

/** How a decided proposal reads: "Approved by Sam", "Declined by Mia: not a bug". */
function endedLine(proposal: Proposal, t: Translate): string {
  if (proposal.status === 'pending') return '';
  if (proposal.status === 'expired') return t('proposal.expired');
  const name = proposal.decidedByName;
  const head =
    proposal.status === 'approved'
      ? name
        ? t('proposal.approvedBy', { name })
        : t('proposal.approved')
      : name
        ? t('proposal.declinedBy', { name })
        : t('proposal.declined');
  const why = proposal.status === 'declined' && proposal.reason ? `: ${proposal.reason}` : '';
  return `${head}${why}`;
}

/** Approve and Decline for one proposal the reader may answer. */
export function ProposalDecision({
  workspaceId,
  proposal,
  onAnswered,
}: {
  workspaceId: string;
  proposal: Proposal;
  onAnswered?: (answered: Proposal) => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const settle = (answered: Proposal) => {
    client.setQueryData(['proposal', workspaceId, proposal.id], { proposal: answered });
    void client.invalidateQueries({ queryKey: ['proposals', workspaceId] });
    void client.invalidateQueries({ queryKey: ['issue', workspaceId, proposal.issueId] });
    // Needs you on the home, wherever it was answered.
    void client.invalidateQueries({ queryKey: PROPOSALS_MINE_KEY });
    onAnswered?.(answered);
  };
  const approve = useMutation({
    mutationFn: () =>
      call(contracts['proposals.approve'], {
        params: { workspaceId, proposalId: proposal.id },
      }),
    onSuccess: ({ proposal: answered }) => settle(answered),
  });
  const decline = useMutation({
    mutationFn: () =>
      call(contracts['proposals.decline'], {
        params: { workspaceId, proposalId: proposal.id },
        body: reason.trim() ? { reason: reason.trim() } : {},
      }),
    onSuccess: ({ proposal: answered }) => settle(answered),
  });
  const busy = approve.isPending || decline.isPending;
  const failed = (approve.error ?? decline.error) as Error | null;

  const submitDecline = (event: FormEvent) => {
    event.preventDefault();
    decline.mutate();
  };

  return (
    <div className="space-y-2">
      {declining ? (
        <form onSubmit={submitDecline} className="flex flex-wrap items-center gap-1.5">
          <label htmlFor={`why-${proposal.id}`} className="sr-only">
            {t('proposal.whyLabel')}
          </label>
          <input
            id={`why-${proposal.id}`}
            // biome-ignore lint/a11y/noAutofocus: opened by pressing Decline, so the reason is where the hand already is.
            autoFocus
            value={reason}
            maxLength={PROPOSAL_REASON_MAX}
            onChange={(event) => setReason(event.target.value)}
            placeholder={t('proposal.whyPlaceholder')}
            className={FIELD}
          />
          <Button type="submit" size="sm" disabled={busy}>
            {t('proposal.decline')}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDeclining(false)}>
            {t('proposal.cancel')}
          </Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => approve.mutate()}>
            {approve.isPending ? t('proposal.approving') : t('proposal.approve')}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDeclining(true)}>
            {t('proposal.decline')}
          </Button>
        </div>
      )}
      {failed ? <InlineError>{failed.message}</InlineError> : null}
    </div>
  );
}

/**
 * Under a proposal's inbox entry: the change in words and, while it waits
 * and it is yours to answer, the two buttons; once answered, how it ended.
 */
export function ProposalAnswer({
  workspaceId,
  proposalId,
  onAnswered,
}: {
  workspaceId: string;
  proposalId: string;
  onAnswered: () => void;
}) {
  const { t } = useT();
  const found = useQuery({
    queryKey: ['proposal', workspaceId, proposalId],
    queryFn: () => call(contracts['proposals.get'], { params: { workspaceId, proposalId } }),
    staleTime: 30_000,
  });
  const proposal = found.data?.proposal;
  if (!proposal) return null;

  return (
    <div className="bg-raised px-4 pb-3">
      {proposal.canDecide ? (
        <ProposalDecision workspaceId={workspaceId} proposal={proposal} onAnswered={onAnswered} />
      ) : (
        <p className="text-[0.6875rem] text-muted">
          {proposal.status === 'pending'
            ? t('proposal.waitingFor', {
                name: proposal.approverName ?? t('proposal.someoneWhoEdits'),
              })
            : endedLine(proposal, t)}
        </p>
      )}
    </div>
  );
}
