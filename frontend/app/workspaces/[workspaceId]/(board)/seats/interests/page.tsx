'use client';

import { InterestsView } from '../../../../../../features/interests/interests-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The register of interests: each member's standing list of what could
 * bear on the group's decisions, beside the seats and yearly dates.
 */
export default function InterestsPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.interests')}
      lead={t('interests.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <InterestsView workspaceId={workspaceId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
