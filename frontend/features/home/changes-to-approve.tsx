'use client';

import Link from 'next/link';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { ProposalDecision } from '../workflows/proposal-answer.tsx';
import type { WaitingProposal } from '../workflows/use-proposals-mine.ts';

/**
 * Changes an agent proposed and you may answer, in Needs you: what it would
 * change, on which issue and where, who proposed it, and Approve or Decline
 * right there. Answered here or anywhere, it leaves the list.
 */
export function ChangesToApprove({
  proposals,
  accentBy,
}: {
  proposals: readonly WaitingProposal[];
  /** Each workspace's accent, as `r g b`. */
  accentBy: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  return (
    // Rows reach out by their own padding, so their words share the card's edge.
    <ul className="-mx-3 space-y-1">
      {proposals.map((proposal) => {
        const accent = accentBy.get(proposal.workspaceId);
        return (
          <li key={proposal.id} className="flex items-start gap-3 rounded-lg px-3 py-3">
            {/* The workspace's colour as a bar, as the issue rows have it; the words stay in ink. */}
            <span
              aria-hidden="true"
              className="mt-1 h-9 w-1 shrink-0 rounded-full opacity-80"
              style={{ backgroundColor: accent ? `rgb(${accent})` : undefined }}
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div>
                <p className="text-[0.9375rem] leading-snug text-content">{proposal.summary}</p>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <Link
                    href={issueHref(proposal.workspaceId, proposal.issueId)}
                    className="min-w-0 truncate rounded hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <span className="font-mono text-faint">{proposal.issueKey}</span>{' '}
                    {proposal.issueTitle}
                  </Link>
                  <span className="truncate">{proposal.workspaceName}</span>
                  <span className="text-faint">
                    {t('home.fromAgent', { name: proposal.agentName })}
                  </span>
                </p>
              </div>
              <ProposalDecision workspaceId={proposal.workspaceId} proposal={proposal} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
