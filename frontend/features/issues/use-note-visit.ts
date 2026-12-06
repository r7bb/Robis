'use client';

import { useEffect } from 'react';
import { noteVisit } from '../../lib/recent-issues.ts';

/** Keep this issue for the palette's Recent group once it has loaded, with its title as it now reads. */
export function useNoteVisit(
  workspaceId: string,
  issueId: string,
  key: string | undefined,
  title: string | undefined,
) {
  useEffect(() => {
    if (key !== undefined && title !== undefined)
      noteVisit(workspaceId, { id: issueId, key, title });
  }, [workspaceId, issueId, key, title]);
}
