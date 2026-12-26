'use client';

import { useParams } from 'next/navigation';
import { SpacesHome } from '../../../../../features/spaces/spaces-home.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';

/** Spaces: the workspace's topics for questions, ideas and tips. */
export default function SpacesPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useT();
  usePageTitle(t('nav.spaces'));
  return <SpacesHome workspaceId={workspaceId} />;
}
