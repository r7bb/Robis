'use client';

import { DelegationsView } from '../../../../../../features/delegations/delegations-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The register of delegated authority: who may decide or approve what, up
 * to what limit, on whose authority, beside the seats and the skills matrix.
 */
export default function DelegationsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.delegations')}
      lead={t('delegations.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <DelegationsView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
