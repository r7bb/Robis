'use client';

import { ReleasesView } from '../../../../../features/releases/releases-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Releases: versions of the work gathered from every board, shipped with notes. */
export default function ReleasesPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.releases')} lead={t('releases.lead')}>
      <ReleasesView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
