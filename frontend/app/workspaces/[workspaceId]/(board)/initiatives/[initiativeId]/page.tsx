'use client';

import { useParams } from 'next/navigation';
import { InitiativeView } from '../../../../../../features/initiatives/initiative-view.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One initiative: its goal, owner, day and status, and its boards’ progress together. */
export default function InitiativePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { initiativeId } = useParams<{ initiativeId: string }>();
  return <InitiativeView workspaceId={workspaceId} initiativeId={initiativeId} role={role} />;
}
