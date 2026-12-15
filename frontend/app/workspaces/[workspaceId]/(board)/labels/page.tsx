'use client';

import { can } from '@robis/shared';
import { LabelsView } from '../../../../../features/labels/labels-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';

/** The workspace's labels and what each is for; members edit them, guests read. */
export default function LabelsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  return (
    <PageFrame
      title="Labels"
      lead="Every label in this workspace and what it is for. The description shows wherever the label does, when you hover it."
    >
      <LabelsView workspaceId={workspaceId} canEdit={role ? can(role, 'project:update') : false} />
    </PageFrame>
  );
}
