'use client';

import { AttendanceView } from '../../../../../../features/attendance/attendance-view.tsx';
import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * The attendance record (organization mode): across a range of days, how
 * many meetings each member was marked present at, beside the seats and
 * the dues. Owners and admins read everyone; each member reads their own.
 */
export default function AttendancePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.attendance')}
      lead={t('attendance.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <AttendanceView workspaceId={workspaceId} role={role} />
      </OrganizationOnly>
    </PageFrame>
  );
}
