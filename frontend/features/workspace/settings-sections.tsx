'use client';

import { can, resolveTheme } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ThemePicker } from '../../components/theme-picker.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  type SettingsPageId,
  type SettingsSectionId,
  sectionsFor,
  settingsPage,
} from '../../lib/settings-pages.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { AssistPolicy } from '../assist/assist-policy.tsx';
import { CheckinsPolicy } from '../checkins/checkins-policy.tsx';
import { CoursePolicy } from '../course/course-policy.tsx';
import { DirectPolicy } from '../direct/direct-policy.tsx';
import { DirectReports } from '../direct/direct-safety.tsx';
import { SharedDocumentLinks } from '../documents/shared-links-admin.tsx';
import { OrganizationPolicy } from '../organization/organization-policy.tsx';
import { ProofPolicy } from '../proof/proof-policy.tsx';
import { StoriesPolicy } from '../stories/stories-policy.tsx';
import { ResolveTargetsSetting } from '../work-days/resolve-targets.tsx';
import { WorkspaceDaysOff } from '../work-days/workspace-days-off.tsx';
import { ExportsPanel } from './exports-panel.tsx';
import { PageFrame, useWorkspaceRole } from './page-frame.tsx';
import { SettingsTabs } from './page-tabs.tsx';
import { PrivateBoardsAdmin } from './private-boards-admin.tsx';
import { PublicRecordPolicy } from './public-record-policy.tsx';
import { SocialExtrasPolicy } from './social-extras-policy.tsx';
import { TwoFactorPolicy } from './two-factor-policy.tsx';
import { UsageCountsPolicy } from './usage-counts-policy.tsx';

type Role = NonNullable<ReturnType<typeof useWorkspaceRole>['role']>;

function section(id: SettingsSectionId, workspaceId: string, role: Role): ReactNode {
  switch (id) {
    case 'days-off':
      return <WorkspaceDaysOff workspaceId={workspaceId} />;
    case 'resolve-targets':
      return <ResolveTargetsSetting workspaceId={workspaceId} />;
    case 'exports':
      return <ExportsPanel workspaceId={workspaceId} />;
    case 'two-factor':
      return <TwoFactorPolicy workspaceId={workspaceId} />;
    case 'private-boards':
      // By name only: an admin reads a private board only once on it.
      return <PrivateBoardsAdmin workspaceId={workspaceId} />;
    case 'document-links':
      return <SharedDocumentLinks workspaceId={workspaceId} />;
    case 'assist':
      return <AssistPolicy workspaceId={workspaceId} />;
    case 'checkins':
      return <CheckinsPolicy workspaceId={workspaceId} role={role} />;
    case 'social-extras':
      return <SocialExtrasPolicy workspaceId={workspaceId} />;
    case 'stories':
      return <StoriesPolicy workspaceId={workspaceId} />;
    case 'direct':
      return <DirectPolicy workspaceId={workspaceId} />;
    case 'reports':
      return <DirectReports workspaceId={workspaceId} />;
    case 'course':
      return <CoursePolicy workspaceId={workspaceId} />;
    case 'organization':
      return <OrganizationPolicy workspaceId={workspaceId} />;
    case 'proof':
      return <ProofPolicy workspaceId={workspaceId} />;
    case 'usage-counts':
      return <UsageCountsPolicy workspaceId={workspaceId} />;
    case 'public-record':
      return <PublicRecordPolicy workspaceId={workspaceId} />;
  }
}

/** The workspace's theme: everyone here sees it, only those who may change the workspace choose it. */
function WorkspaceTheme({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const workspace = useQuery({ ...workspaceQuery(workspaceId) });
  return (
    <section className="mb-3 rounded-lg border border-line bg-raised p-4">
      <ThemePicker
        workspaceId={workspaceId}
        current={resolveTheme(workspace.data?.workspace.theme).id}
        canEdit={canEdit}
      />
    </section>
  );
}

/**
 * One page of the workspace's settings: its heading, the tabs beside it and
 * the sections this role may change there, in order. The export, being
 * something taken away rather than a switch, stands a little apart.
 */
export function SettingsPageView({ id }: { id: SettingsPageId }) {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  const page = settingsPage(id);
  const ids = sectionsFor(page, role);
  const switches = ids.filter((entry) => entry !== 'exports');
  const exports = ids.includes('exports');

  return (
    <PageFrame title={t(page.title)} lead={t(page.lead)} tabs={<SettingsTabs role={role} />}>
      {role && id === 'general' ? (
        <WorkspaceTheme workspaceId={workspaceId} canEdit={can(role, 'workspace:update')} />
      ) : null}
      {role && ids.length === 0 ? (
        <p className="text-sm text-muted">{t('settings.nothingForYou')}</p>
      ) : null}
      {role && switches.length > 0 ? (
        <div className="space-y-3">
          {switches.map((entry) => (
            <div key={entry}>{section(entry, workspaceId, role)}</div>
          ))}
        </div>
      ) : null}
      {role && exports ? (
        <div className={switches.length > 0 ? 'mt-12' : undefined}>
          {section('exports', workspaceId, role)}
        </div>
      ) : null}
    </PageFrame>
  );
}
