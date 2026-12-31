'use client';

import { OrganizationOnly } from '../../../../../../features/organization/organization-off.tsx';
import { ResolutionsView } from '../../../../../../features/resolutions/resolutions-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { PageTabs } from '../../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';
import { SEATS_TABS } from '../../../../../../lib/page-tabs.ts';

/**
 * Written resolutions: the voting seats decide a matter without meeting,
 * beside the seats and the register of interests.
 */
export default function ResolutionsPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame
      title={t('nav.resolutions')}
      lead={t('resolutions.lead')}
      tabs={<PageTabs tabs={SEATS_TABS} label={t('seats.views')} />}
    >
      <OrganizationOnly workspaceId={workspaceId}>
        <ResolutionsView workspaceId={workspaceId} />
      </OrganizationOnly>
    </PageFrame>
  );
}
