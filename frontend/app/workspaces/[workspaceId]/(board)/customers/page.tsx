'use client';

import { CustomersView } from '../../../../../features/customers/customers-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Customers: who asked for what, most open requests first; named on an issue's Requested by. */
export default function CustomersPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.customers')} lead={t('customers.lead')}>
      <CustomersView workspaceId={workspaceId} />
    </PageFrame>
  );
}
