'use client';

import { useParams } from 'next/navigation';
import { RetroView } from '../../../../../../features/retros/retro-view.tsx';

/** One retrospective: its three columns of cards, their +1s, and what each became. */
export default function RetroPage() {
  const { workspaceId, retroId } = useParams<{ workspaceId: string; retroId: string }>();
  return <RetroView workspaceId={workspaceId} retroId={retroId} />;
}
