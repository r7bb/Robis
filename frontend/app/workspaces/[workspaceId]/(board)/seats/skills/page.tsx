'use client';

import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { SkillsView } from '../../../../../../features/skills/skills-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The board skills matrix: the skills the board needs and how each member
 * rates themselves on them, beside the seats and the register of interests.
 */
export default function SkillsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.skills')}
      lead={t('skills.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <SkillsView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
