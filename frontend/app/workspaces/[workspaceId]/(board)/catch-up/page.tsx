'use client';

import { useParams } from 'next/navigation';
import { CatchUpView } from '../../../../../features/joining/catch-up-view.tsx';

/** Catching up as someone new: what the team agreed, decided and has waiting. */
export default function CatchUpPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  return <CatchUpView workspaceId={workspaceId} />;
}
