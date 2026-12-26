'use client';

import { InitiativesView } from '../../../../../features/initiatives/initiatives-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Initiatives: goals that group several boards, with their progress and health together. */
export default function InitiativesPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.initiatives')} lead={t('initiative.lead')}>
      <InitiativesView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
