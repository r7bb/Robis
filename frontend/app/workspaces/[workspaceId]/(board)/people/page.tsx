'use client';

import { can, type Permission } from '@robis/shared';
import { AgentList } from '../../../../../components/agent-list.tsx';
import { MemberList } from '../../../../../components/member-list.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { SettingsTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/**
 * Who is in the workspace, their roles, invitations and the agents: a tab
 * of the workspace's settings. The workspace's switches and its export are
 * on the General tab.
 */
export default function PeoplePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  const may = (permission: Permission) => Boolean(role && can(role, permission));

  return (
    <PageFrame title={t('nav.people')} lead={t('people.lead')} tabs={<SettingsTabs role={role} />}>
      {/* People first: the page is named for them. */}
      <MemberList workspaceId={workspaceId} viewerRole={role} />
      {may('agent:manage') ? (
        <div className="mt-12">
          <AgentList workspaceId={workspaceId} />
        </div>
      ) : null}
    </PageFrame>
  );
}
