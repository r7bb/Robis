'use client';

import { SavedView } from '../../../../../features/chat/saved-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';

/** The chat messages you saved to come back to; yours alone. */
export default function SavedPage() {
  const { workspaceId } = useWorkspaceRole();
  return (
    <PageFrame title="Saved" lead="Chat messages you saved to come back to. Only you see them.">
      <SavedView workspaceId={workspaceId} />
    </PageFrame>
  );
}
