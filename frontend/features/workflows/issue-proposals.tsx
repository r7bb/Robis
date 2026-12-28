'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { ProposalDecision } from './proposal-answer.tsx';
import { lapsesLine } from './proposal-lapse.ts';

/**
 * On an issue: changes an agent proposed that still wait for a person. The
 * change in words, who proposed it and who is asked, how long it waits,
 * and the answer buttons for whoever may give one. Nothing shows when
 * nothing waits.
 */
export function IssueProposals({ workspaceId, issueId }: { workspaceId: string; issueId: string }) {
  const proposals = useQuery({
    queryKey: ['proposals', workspaceId, issueId],
    queryFn: () => call(contracts['proposals.forIssue'], { params: { workspaceId, issueId } }),
  });
  const waiting = proposals.data?.proposals ?? [];
  const { t, locale } = useT();
  if (waiting.length === 0) return null;

  return (
    <section aria-labelledby="proposed-heading" className="mt-4 space-y-2">
      <h2 id="proposed-heading" className="sr-only">
        {t('proposal.heading')}
      </h2>
      {waiting.map((proposal) => (
        <article
          key={proposal.id}
          className="rounded-lg border border-accent-soft/30 bg-accent/5 px-3 py-2.5 sm:px-4"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium text-content">{proposal.agentName}</span>
            <AgentBadge />
            <span className="text-sm text-muted">{t('proposal.proposes')}</span>
          </div>
          <p className="mt-1 text-pretty text-sm text-content">{proposal.summary}</p>
          <p className="mt-0.5 text-[0.6875rem] text-faint">
            {proposal.approverName
              ? t('proposal.forName', { name: proposal.approverName })
              : t('proposal.forAnyone')}
            {' · '}
            {lapsesLine(proposal.expiresAt, Date.now(), locale)}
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
