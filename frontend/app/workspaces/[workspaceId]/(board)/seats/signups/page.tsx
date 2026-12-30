'use client';

import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { SignupSheetsView } from '../../../../../../features/signup-sheets/signup-sheets-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * Volunteer sign-up sheets (organization mode), beside the service hours
 * record: an owner or admin makes a sheet for an event with shifts, every
 * member claims a place or joins a waitlist, and after the day the hours
 * of those who showed up are credited.
 */
export default function SignupSheetsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.signups')}
      lead={t('signups.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <SignupSheetsView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
