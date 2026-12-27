'use client';

import { CheckinsView } from '../../../../../features/checkins/checkins-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Team check ins: the round open now, to answer, and your own results (D2, D3). */
export default function CheckinsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.checkins')} lead={t('checkins.lead')}>
      {role ? <CheckinsView workspaceId={workspaceId} role={role} /> : null}
    </PageFrame>
  );
}
