'use client';

import { can } from '@robis/shared';
import { ChatBridgePanel } from '../../../../../features/automations/chat-bridge-panel.tsx';
import { GitHubPanel } from '../../../../../features/automations/github-panel.tsx';
import { RulesView } from '../../../../../features/automations/rules-view.tsx';
import { WebhooksPanel } from '../../../../../features/automations/webhooks-panel.tsx';
import { WorkflowsPanel } from '../../../../../features/workflows/workflows-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { SettingsTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/**
 * Agent workflows for everyone to read, then automation rules (B9) and
 * outgoing webhooks (C7), GitHub, Slack and Discord for administrators.
 */
export default function AutomationsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const manages = role ? can(role, 'automation:manage') : false;
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.automations')}
      lead={t('automations.lead')}
      tabs={<SettingsTabs role={role} />}
    >
      <div className="space-y-12">
        {role ? <WorkflowsPanel workspaceId={workspaceId} canManage={manages} /> : null}
        {role && !manages ? (
          <p className="text-sm text-muted">{t('automations.adminsOnly')}</p>
        ) : (
          <>
            <RulesView workspaceId={workspaceId} />
            {role && can(role, 'webhook:manage') ? (
              <>
                <WebhooksPanel workspaceId={workspaceId} />
                <GitHubPanel workspaceId={workspaceId} />
                <ChatBridgePanel workspaceId={workspaceId} />
              </>
            ) : null}
          </>
        )}
      </div>
    </PageFrame>
  );
}
