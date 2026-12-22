'use client';

import { can, type Permission } from '@robis/shared';
import { AgentList } from '../../../../../components/agent-list.tsx';
import { MemberList } from '../../../../../components/member-list.tsx';
import { AssistPolicy } from '../../../../../features/assist/assist-policy.tsx';
import { DirectPolicy } from '../../../../../features/direct/direct-policy.tsx';
import { DirectReports } from '../../../../../features/direct/direct-safety.tsx';
import { StoriesPolicy } from '../../../../../features/stories/stories-policy.tsx';
import { WorkspaceDaysOff } from '../../../../../features/work-days/workspace-days-off.tsx';
import { ExportsPanel } from '../../../../../features/workspace/exports-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { TwoFactorPolicy } from '../../../../../features/workspace/two-factor-policy.tsx';

/** Who is in the workspace, their roles, invitations, the agents, and the export. */
export default function PeoplePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const may = (permission: Permission) => Boolean(role && can(role, permission));

  return (
    <PageFrame
      title="People"
      lead="Members and their roles, invitations, and the agents an admin has added."
    >
      {/* The workspace's switches, together as one group of cards. */}
      <div className="mb-12 space-y-3 empty:hidden">
        {may('workspace:update') ? <TwoFactorPolicy workspaceId={workspaceId} /> : null}
        {may('workspace:update') ? <AssistPolicy workspaceId={workspaceId} /> : null}
        {may('workspace:update') ? <WorkspaceDaysOff workspaceId={workspaceId} /> : null}
        {may('story:configure') ? <StoriesPolicy workspaceId={workspaceId} /> : null}
        {may('direct:configure') ? <DirectPolicy workspaceId={workspaceId} /> : null}
        {may('direct:reports') ? <DirectReports workspaceId={workspaceId} /> : null}
      </div>
      <MemberList workspaceId={workspaceId} viewerRole={role} />
      {may('agent:manage') ? (
        <div className="mt-12">
          <AgentList workspaceId={workspaceId} />
        </div>
      ) : null}
      {may('workspace:export') ? (
        <div className="mt-12">
          <ExportsPanel workspaceId={workspaceId} />
        </div>
      ) : null}
    </PageFrame>
  );
}
