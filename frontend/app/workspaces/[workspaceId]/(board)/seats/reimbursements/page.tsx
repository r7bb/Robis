'use client';

import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { ReimbursementsView } from '../../../../../../features/reimbursements/reimbursements-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * Reimbursements (organization mode): members ask to be paid back, with
 * receipts, and the approving seats decide in order, beside the seats
 * they belong to.
 */
export default function ReimbursementsPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.reimbursements')}
      lead={t('reimburse.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <ReimbursementsView workspaceId={workspaceId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
