'use client';

import { SignalsView } from '../../../../../features/signals/signals-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Signals: customer requests grouped by what they are about, the most asked for first. */
export default function SignalsPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.signals')} lead={t('signals.lead')}>
      <SignalsView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
