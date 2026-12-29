'use client';

import { useParams } from 'next/navigation';
import { SeatView } from '../../../../../../features/seats/seat-view.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One seat: its duties, holders, binder and what it owns. */
export default function SeatPage() {
  const { workspaceId } = useWorkspaceRole();
  const { seatId } = useParams<{ seatId: string }>();
  return <SeatView workspaceId={workspaceId} seatId={seatId} />;
}
