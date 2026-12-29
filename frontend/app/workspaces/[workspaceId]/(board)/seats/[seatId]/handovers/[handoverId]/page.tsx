'use client';

import { useParams } from 'next/navigation';
import { HandoverView } from '../../../../../../../../features/seats/handover-view.tsx';
import { useWorkspaceRole } from '../../../../../../../../features/workspace/page-frame.tsx';

/** One handover between a seat's holders: its checklist, letter and retrospective. */
export default function SeatHandoverPage() {
  const { workspaceId } = useWorkspaceRole();
  const { seatId, handoverId } = useParams<{ seatId: string; handoverId: string }>();
  return <HandoverView workspaceId={workspaceId} seatId={seatId} handoverId={handoverId} />;
}
