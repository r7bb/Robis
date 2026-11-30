'use client';

import { useParams } from 'next/navigation';
import { TriageView } from '../../../../../../../features/triage/triage-view.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';

/** A board's triage inbox: work from outside, waiting for someone to decide. */
export default function TriagePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { projectId } = useParams<{ projectId: string }>();
  return (
    <PageFrame
      wide
      title="Triage"
      lead="Issues from outside the team’s own planning wait here until someone accepts, declines, marks a copy or snoozes each one."
    >
      <TriageView workspaceId={workspaceId} projectId={projectId} role={role} />
    </PageFrame>
  );
}
