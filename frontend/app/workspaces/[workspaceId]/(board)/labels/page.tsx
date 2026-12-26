'use client';

import { can } from '@robis/shared';
import { LabelsView } from '../../../../../features/labels/labels-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** The workspace's labels and what each is for; members edit them, guests read. */
export default function LabelsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('labels.title')} lead={t('labels.lead')}>
      <LabelsView workspaceId={workspaceId} canEdit={role ? can(role, 'project:update') : false} />
    </PageFrame>
  );
}
