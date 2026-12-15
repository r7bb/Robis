'use client';

import { contracts, type WorkflowView } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { AgentBadge } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';

/**
 * Agent workflows on the Agents page: each workflow that is on, or has
 * proposed anything, with its proposals over thirty days by how they
 * ended, its runs this month and its calls to a language model. The same
 * list the Automations page shows, so both read the same numbers.
 */

const shown = (workflow: WorkflowView) => {
  const { approved, declined, expired, pending } = workflow.proposals;
  return workflow.enabled || approved + declined + expired + pending > 0;
};

const CELL = 'border-t border-line px-4 py-2';

export function WorkflowProposals({ workspaceId }: { workspaceId: string }) {
  const list = useQuery({
    queryKey: ['workflows', workspaceId],
    queryFn: () => call(contracts['workflows.list'], { params: { workspaceId } }),
  });
  if (list.isError) {
    return (
      <p role="alert" className="text-sm text-muted">
        The workflows could not be loaded. Try again in a moment.
      </p>
    );
  }
  const rows = list.data?.workflows.filter(shown) ?? [];
  if (!list.data || rows.length === 0) return null;

  return (
    <section aria-labelledby="workflow-proposals-heading">
      <h2 id="workflow-proposals-heading" className="text-sm font-medium text-faint">
        Workflows and their proposals
      </h2>
      <p className="mt-1 max-w-[62ch] text-sm text-muted">
        Proposals over the last thirty days by how they ended. One nobody answers in seven days
        lapses.
      </p>
      <div className="mt-3 overflow-x-auto rounded-lg border border-line bg-raised">
        <table className="w-full min-w-[36rem] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-faint">
              <th className="px-4 py-2 font-medium">Workflow</th>
              <th className="px-4 py-2 font-medium">Approved</th>
              <th className="px-4 py-2 font-medium">Declined</th>
              <th className="px-4 py-2 font-medium">Lapsed</th>
              <th className="px-4 py-2 font-medium">Waiting</th>
              <th className="px-4 py-2 font-medium">Runs this month</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map((workflow) => (
              <tr key={workflow.key}>
                <td className={`${CELL} text-content`}>
                  <span className="flex items-center gap-2">
                    {workflow.name} <AgentBadge />
                  </span>
                  {workflow.rewordable && workflow.providerCallsThisMonth > 0 ? (
                    <span className="mt-0.5 block text-xs text-faint">
                      {workflow.providerCallsThisMonth} language model{' '}
                      {workflow.providerCallsThisMonth === 1 ? 'call' : 'calls'} this month
                    </span>
                  ) : null}
                </td>
                <td className={`${CELL} text-muted`}>{workflow.proposals.approved}</td>
                <td className={`${CELL} text-muted`}>{workflow.proposals.declined}</td>
                <td className={`${CELL} text-muted`}>{workflow.proposals.expired}</td>
                <td className={`${CELL} text-faint`}>{workflow.proposals.pending}</td>
                <td className={`${CELL} text-faint`}>{workflow.runsThisMonth}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
