'use client';

import { useParams } from 'next/navigation';
import { WelcomeBriefView } from '../../../../../features/welcome-brief/welcome-brief-view.tsx';

/** A welcome brief: what the record says, for someone new here or new to a seat. */
export default function WelcomeBriefPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <WelcomeBriefView workspaceId={workspaceId} />;
}
