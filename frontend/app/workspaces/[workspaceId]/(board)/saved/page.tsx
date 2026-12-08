'use client';

import { SavedView } from '../../../../../features/chat/saved-view.tsx';
import { StarredList } from '../../../../../features/issues/starred-list.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';

/** What you kept to come back to: starred issues and saved messages; yours alone. */
export default function SavedPage() {
  const { workspaceId } = useWorkspaceRole();
  return (
    <PageFrame
      title="Saved"
      lead="Issues you starred and chat messages you saved, to come back to. Only you see them."
    >
      <StarredList workspaceId={workspaceId} />
      <h2 className="mb-2 text-sm font-semibold text-content">Saved messages</h2>
      <SavedView workspaceId={workspaceId} />
    </PageFrame>
  );
}
