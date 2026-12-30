'use client';

import { DuesView } from '../../../../../../features/dues/dues-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The dues record (organization mode): who has paid each dues period,
 * kept by the owners and admins and the paying seat's holder, beside the
 * seats and reimbursements.
 */
export default function DuesPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.dues')}
      lead={t('dues.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <DuesView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
