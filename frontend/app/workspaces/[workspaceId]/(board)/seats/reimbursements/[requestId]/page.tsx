'use client';

import { useParams } from 'next/navigation';
import { OrganizationOnly } from '../../../../../../../features/organization/organization-off.tsx';
import { ReimbursementDetailView } from '../../../../../../../features/reimbursements/reimbursement-detail.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../../lib/page-tabs.ts';

/** One reimbursement request: where it stands, its receipts and steps, and what you may do. */
export default function ReimbursementPage() {
  const { workspaceId } = useWorkspaceRole();
  const { requestId } = useParams<{ requestId: string }>();
  const { t } = useT();
  return (
    <PageFrame
      title={t('reimburse.oneTitle')}
      lead={t('reimburse.oneLead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <ReimbursementDetailView workspaceId={workspaceId} requestId={requestId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
