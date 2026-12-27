'use client';

import { useParams } from 'next/navigation';
import { DecisionView } from '../../../../../../features/decisions/decision-view.tsx';
import { useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';

/** One decision, with its options, sources, history and whether its words still hold. */
export default function DecisionPage() {
  const { workspaceId } = useWorkspaceRole();
  const { decisionId } = useParams<{ decisionId: string }>();
  return <DecisionView workspaceId={workspaceId} decisionId={decisionId} />;
}
