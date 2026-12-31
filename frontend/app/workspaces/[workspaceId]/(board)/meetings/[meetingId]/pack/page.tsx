'use client';

import { useParams } from 'next/navigation';
import { MeetingPack } from '../../../../../../../features/meetings/papers/meeting-pack.tsx';

/** A meeting's pack: its agenda and papers in full, to print or save as a PDF. */
export default function MeetingPackPage() {
  const { workspaceId, meetingId } = useParams<{ workspaceId: string; meetingId: string }>();
  return <MeetingPack workspaceId={workspaceId} meetingId={meetingId} />;
}
