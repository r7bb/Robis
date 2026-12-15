'use client';

import { contracts, type Proposal } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { ProposalDecision } from './proposal-answer.tsx';

/**
 * On an issue: changes an agent proposed that still wait for a person. The
 * change in words, who proposed it and who is asked, how long it waits,
 * and the answer buttons for whoever may give one. Nothing shows when
 * nothing waits.
 */

const DAY_MS = 86_400_000;

/** "Lapses today", "Lapses in 3 days". */
function lapses(expiresAt: Proposal['expiresAt']): string {
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / DAY_MS);
  if (days <= 1) return 'Lapses within a day';
  return `Lapses in ${days} days`;
}

export function IssueProposals({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const proposals = useQuery({
    queryKey: ['proposals', workspaceId, issueId],
    queryFn: () => call(contracts['proposals.forIssue'], { params: { workspaceId, issueId } }),
  });
  const waiting = proposals.data?.proposals ?? [];
  if (waiting.length === 0) return null;

  return (
    <section aria-labelledby="proposed-heading" className="mt-4 space-y-2">
      <h2 id="proposed-heading" className="sr-only">
        Proposed changes
      </h2>
      {waiting.map((proposal) => (
        <article
          key={proposal.id}
          className="rounded-lg border border-accent-soft/30 bg-accent/5 px-3 py-2.5 sm:px-4"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium text-content">{proposal.agentName}</span>
            <AgentBadge />
            <span className="text-sm text-muted">proposes</span>
          </div>
          <p className="mt-1 text-pretty text-sm text-content">{proposal.summary}</p>
          <p className="mt-0.5 text-[11px] text-faint">
            {proposal.approverName
              ? `For ${proposal.approverName} to answer`
              : 'For anyone who edits issues'}
            {' · '}
            {lapses(proposal.expiresAt)}
          </p>
          {proposal.canDecide ? (
            <div className="mt-2">
              <ProposalDecision workspaceId={workspaceId} proposal={proposal} />
            </div>
          ) : null}
        </article>
      ))}
    </section>
  );
}
