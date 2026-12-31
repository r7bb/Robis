'use client';

import { ReviewRegister } from '../../../../../../features/documents/review-register.tsx';
import { OrgDatesView } from '../../../../../../features/org-dates/org-dates-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The organization calendar (O7): the yearly dates each seat, or everyone,
 * must not forget, beside the seats they land on; under them, the
 * documents read again on a cycle.
 */
export default function OrgDatesPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.orgDates')}
      lead={t('orgDates.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <OrgDatesView workspaceId={workspaceId} />
        <ReviewRegister workspaceId={workspaceId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
