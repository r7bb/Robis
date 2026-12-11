'use client';

import { useParams } from 'next/navigation';
import { SpacesHome } from '../../../../../features/spaces/spaces-home.tsx';
import { usePageTitle } from '../../../../../lib/page-title.ts';

/** Spaces: the workspace's topics for questions, ideas and tips. */
export default function SpacesPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  usePageTitle('Spaces');
  return <SpacesHome workspaceId={workspaceId} />;
}
