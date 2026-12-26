'use client';

import { useParams } from 'next/navigation';
import { FeedView } from '../../../../../features/feed/feed-view.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';

/** The workspace's feed (Phase 2c). */
export default function FeedPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useT();
  usePageTitle(t('nav.feed'));
  return <FeedView workspaceId={workspaceId} />;
}
