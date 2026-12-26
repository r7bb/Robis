'use client';

import { SavedView } from '../../../../../features/chat/saved-view.tsx';
import { StarredList } from '../../../../../features/issues/starred-list.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** What you kept to come back to: starred issues and saved messages; yours alone. */
export default function SavedPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.saved')} lead={t('saved.lead')}>
      <StarredList workspaceId={workspaceId} />
      <h2 className="mb-2 text-sm font-semibold text-content">{t('saved.messages')}</h2>
      <SavedView workspaceId={workspaceId} />
    </PageFrame>
  );
}
