'use client';

import { DecisionsView } from '../../../../../features/decisions/decisions-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Decisions: what the team chose, why, and what it set aside, with where each was said. */
export default function DecisionsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.decisions')} lead={t('decision.lead')}>
      <DecisionsView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
