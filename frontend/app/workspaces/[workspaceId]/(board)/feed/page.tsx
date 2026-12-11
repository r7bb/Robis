'use client';

import { useParams } from 'next/navigation';
import { FeedView } from '../../../../../features/feed/feed-view.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';

/** The workspace's feed (Phase 2c). */
export default function FeedPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  usePageTitle('Feed');
  return <FeedView workspaceId={workspaceId} />;
}
