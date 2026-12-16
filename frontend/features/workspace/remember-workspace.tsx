'use client';

import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { rememberWorkspace } from '../../lib/last-workspace.ts';

/** Notes the workspace open now, for the installed app's shortcuts. Draws nothing. */
export function RememberWorkspace() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  useEffect(() => {
    if (workspaceId) rememberWorkspace(workspaceId);
  }, [workspaceId]);
  return null;
}
