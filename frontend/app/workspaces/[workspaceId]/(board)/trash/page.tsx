'use client';

import { can } from '@robis/shared';
import { TrashView } from '../../../../../features/trash/trash-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { SettingsTabs } from '../../../../../features/workspace/page-tabs.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { may } from '../../../../../lib/permissions.ts';

/** The Trash: deleted issues kept for 30 days, for whoever may delete issues. */
export default function TrashPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.trash')} lead={t('trash.lead')} tabs={<SettingsTabs role={role} />}>
      {role ? (
        <TrashView
          workspaceId={workspaceId}
          allowed={may(role, 'deleteIssue')}
          mayPurge={can(role, 'project:delete')}
        />
      ) : null}
    </PageFrame>
  );
}
