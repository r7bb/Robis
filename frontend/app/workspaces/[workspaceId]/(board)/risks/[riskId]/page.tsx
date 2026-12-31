'use client';

import { useParams } from 'next/navigation';
import { RiskDetail } from '../../../../../../features/risks/risk-detail.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One risk, with its score, owner, review day and what is being done about it. */
export default function RiskPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { riskId } = useParams<{ riskId: string }>();
  return <RiskDetail workspaceId={workspaceId} riskId={riskId} role={role} />;
}
