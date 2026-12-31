'use client';

import { RisksView } from '../../../../../features/risks/risks-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** The risk register: what could go wrong, how likely and how bad, who owns it and when to look again. */
export default function RisksPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.risks')} lead={t('risks.lead')}>
      <RisksView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
