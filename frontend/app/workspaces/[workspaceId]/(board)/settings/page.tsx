'use client';

import { can, type Permission, resolveTheme } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { ThemePicker } from '../../../../../components/theme-picker.tsx';
import { AssistPolicy } from '../../../../../features/assist/assist-policy.tsx';
import { CheckinsPolicy } from '../../../../../features/checkins/checkins-policy.tsx';
import { CoursePolicy } from '../../../../../features/course/course-policy.tsx';
import { DirectPolicy } from '../../../../../features/direct/direct-policy.tsx';
import { DirectReports } from '../../../../../features/direct/direct-safety.tsx';
import { SharedDocumentLinks } from '../../../../../features/documents/shared-links-admin.tsx';
import { ProofPolicy } from '../../../../../features/proof/proof-policy.tsx';
import { StoriesPolicy } from '../../../../../features/stories/stories-policy.tsx';
import { ResolveTargetsSetting } from '../../../../../features/work-days/resolve-targets.tsx';
import { WorkspaceDaysOff } from '../../../../../features/work-days/workspace-days-off.tsx';
import { ExportsPanel } from '../../../../../features/workspace/exports-panel.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { SettingsTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { PrivateBoardsAdmin } from '../../../../../features/workspace/private-boards-admin.tsx';
import { TwoFactorPolicy } from '../../../../../features/workspace/two-factor-policy.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { workspaceQuery } from '../../../../../lib/workspace-query.ts';

/**
 * The workspace's own settings, opened from its name: its theme, the
 * switches, for those who may change them, and the export. People,
 * Automations and Trash are tabs beside it.
 */
export default function WorkspaceSettingsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  const may = (permission: Permission) => Boolean(role && can(role, permission));
  // The switches an admin changes, in the order they are read.
  const forAdmins = may('workspace:update')
    ? [
        <TwoFactorPolicy key="two-factor" workspaceId={workspaceId} />,
        <AssistPolicy key="assist" workspaceId={workspaceId} />,
        <WorkspaceDaysOff key="days-off" workspaceId={workspaceId} />,
        <ResolveTargetsSetting key="resolve-targets" workspaceId={workspaceId} />,
        <SharedDocumentLinks key="document-links" workspaceId={workspaceId} />,
        <CoursePolicy key="course" workspaceId={workspaceId} />,
        <ProofPolicy key="proof" workspaceId={workspaceId} />,
      ]
    : [];
  const settings = [
    ...forAdmins,
    // By name only: an admin reads a private board only once on it.
    may('project:privacy') ? (
      <PrivateBoardsAdmin key="private-boards" workspaceId={workspaceId} />
    ) : null,
    role && may('checkin:configure') ? (
      <CheckinsPolicy key="checkins" workspaceId={workspaceId} role={role} />
    ) : null,
    may('story:configure') ? <StoriesPolicy key="stories" workspaceId={workspaceId} /> : null,
    may('direct:configure') ? <DirectPolicy key="direct" workspaceId={workspaceId} /> : null,
    may('direct:reports') ? <DirectReports key="reports" workspaceId={workspaceId} /> : null,
  ].filter(Boolean);
  const exports = may('workspace:export');

  return (
    <PageFrame
      title={t('settings.title')}
      lead={t('settings.lead')}
      tabs={<SettingsTabs role={role} />}
    >
      {role ? (
        // Everyone here sees the same theme; only those who may change the workspace choose it.
        <section className="mb-3 rounded-lg border border-line bg-raised p-4">
          <ThemePicker
            workspaceId={workspaceId}
            current={resolveTheme(workspace.data?.workspace.theme).id}
            canEdit={may('workspace:update')}
          />
        </section>
      ) : null}
      {role && settings.length === 0 && !exports ? (
        <p className="text-sm text-muted">{t('settings.nothingForYou')}</p>
      ) : null}
      {settings.length > 0 ? <div className="space-y-3">{settings}</div> : null}
      {exports ? (
        <div className={settings.length > 0 ? 'mt-12' : undefined}>
          <ExportsPanel workspaceId={workspaceId} />
        </div>
      ) : null}
    </PageFrame>
  );
}
