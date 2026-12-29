'use client';

import { OrganizationOnly } from '../../../../../features/organization/organization-off.tsx';
import { SeatsView } from '../../../../../features/seats/seats-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../lib/page-tabs.ts';

/** Seats: the roles the group fills each term, who holds each now, and when their term ends. */
export default function SeatsPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.seats')}
      lead={t('seats.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <SeatsView workspaceId={workspaceId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
