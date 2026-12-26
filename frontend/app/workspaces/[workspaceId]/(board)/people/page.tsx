'use client';

import { can, type Permission } from '@robis/shared';
import { AgentList } from '../../../../../components/agent-list.tsx';
import { MemberList } from '../../../../../components/member-list.tsx';
import { AssistPolicy } from '../../../../../features/assist/assist-policy.tsx';
import { DirectPolicy } from '../../../../../features/direct/direct-policy.tsx';
import { DirectReports } from '../../../../../features/direct/direct-safety.tsx';
import { SharedDocumentLinks } from '../../../../../features/documents/shared-links-admin.tsx';
import { StoriesPolicy } from '../../../../../features/stories/stories-policy.tsx';
import { ResolveTargetsSetting } from '../../../../../features/work-days/resolve-targets.tsx';
import { WorkspaceDaysOff } from '../../../../../features/work-days/workspace-days-off.tsx';
import { ExportsPanel } from '../../../../../features/workspace/exports-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { TwoFactorPolicy } from '../../../../../features/workspace/two-factor-policy.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Who is in the workspace, their roles, invitations, the agents, and the export. */
export default function PeoplePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  const may = (permission: Permission) => Boolean(role && can(role, permission));

  return (
    <PageFrame title={t('nav.people')} lead={t('people.lead')}>
      {/* People first: the page is named for them. */}
      <MemberList workspaceId={workspaceId} viewerRole={role} />
      {may('agent:manage') ? (
        <div className="mt-12">
          <AgentList workspaceId={workspaceId} />
        </div>
      ) : null}
      <WorkspaceSettings workspaceId={workspaceId} may={may} />
      {may('workspace:export') ? (
        <div className="mt-12">
          <ExportsPanel workspaceId={workspaceId} />
        </div>
      ) : null}
    </PageFrame>
  );
}

/** The workspace's switches, together under one heading, for those who may change them. */
function WorkspaceSettings({
  workspaceId,
  may,
}: {
  workspaceId: string;
  may: (permission: Permission) => boolean;
}) {
  const { t } = useT();
  const settings = [
    may('workspace:update') ? <TwoFactorPolicy key="two-factor" workspaceId={workspaceId} /> : null,
    may('workspace:update') ? <AssistPolicy key="assist" workspaceId={workspaceId} /> : null,
    may('workspace:update') ? <WorkspaceDaysOff key="days-off" workspaceId={workspaceId} /> : null,
    may('workspace:update') ? (
      <ResolveTargetsSetting key="resolve-targets" workspaceId={workspaceId} />
    ) : null,
    may('workspace:update') ? (
      <SharedDocumentLinks key="document-links" workspaceId={workspaceId} />
    ) : null,
    may('story:configure') ? <StoriesPolicy key="stories" workspaceId={workspaceId} /> : null,
    may('direct:configure') ? <DirectPolicy key="direct" workspaceId={workspaceId} /> : null,
    may('direct:reports') ? <DirectReports key="reports" workspaceId={workspaceId} /> : null,
  ].filter(Boolean);
  if (settings.length === 0) return null;
  return (
    <section aria-labelledby="workspace-settings-heading" className="mt-12">
      <h2 id="workspace-settings-heading" className="text-sm font-semibold text-content">
        {t('people.settings')}
      </h2>
      <div className="mt-4 space-y-3">{settings}</div>
    </section>
  );
}
