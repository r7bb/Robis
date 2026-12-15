'use client';

import { can } from '@robis/shared';
import { GitHubPanel } from '../../../../../features/automations/github-panel.tsx';
import { RulesView } from '../../../../../features/automations/rules-view.tsx';
import { WebhooksPanel } from '../../../../../features/automations/webhooks-panel.tsx';
import { WorkflowsPanel } from '../../../../../features/workflows/workflows-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';

/**
 * Agent workflows for everyone to read, then automation rules (B9) and
 * outgoing webhooks (C7) for administrators.
 */
export default function AutomationsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const manages = role ? can(role, 'automation:manage') : false;
  return (
    <PageFrame
      title="Automations"
      lead="Workflows run by agents, rules that do one thing when something happens to an issue, webhooks that tell another system, and GitHub pull requests on issues."
    >
      <div className="space-y-12">
        {role ? <WorkflowsPanel workspaceId={workspaceId} canManage={manages} /> : null}
        {role && !manages ? (
          <p className="text-sm text-muted">Only administrators manage rules and webhooks.</p>
        ) : (
          <>
            <RulesView workspaceId={workspaceId} />
            {role && can(role, 'webhook:manage') ? (
              <>
                <WebhooksPanel workspaceId={workspaceId} />
                <GitHubPanel workspaceId={workspaceId} />
              </>
            ) : null}
          </>
        )}
      </div>
    </PageFrame>
  );
}
