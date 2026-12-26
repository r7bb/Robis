'use client';

import { InitiativesView } from '../../../../../features/initiatives/initiatives-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';

/** Initiatives: goals that group several boards, with their progress and health together. */
export default function InitiativesPage() {
  const { workspaceId, role } = useWorkspaceRole();
  return (
    <PageFrame
      title="Initiatives"
      lead="Goals that span several boards. Each shows how much of its boards’ work is closed and how the boards say they are going."
    >
      <InitiativesView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
