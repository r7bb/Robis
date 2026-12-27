'use client';

import { can } from '@robis/shared';
import { TypesView } from '../../../../../features/issue-types/types-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** The workspace's issue types; those who set up boards manage them, everyone else reads. */
export default function TypesPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('types.title')} lead={t('types.lead')}>
      <TypesView workspaceId={workspaceId} canEdit={role ? can(role, 'project:update') : false} />
    </PageFrame>
  );
}
