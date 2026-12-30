'use client';

import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { ServiceHoursView } from '../../../../../../features/service-hours/service-hours-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The service hours record (organization mode), beside the dues and the
 * attendance: each member logs their own volunteer hours and an owner or
 * admin approves them. Owners and admins read everyone's; each member
 * reads their own.
 */
export default function ServiceHoursPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.serviceHours')}
      lead={t('serviceHours.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <ServiceHoursView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
