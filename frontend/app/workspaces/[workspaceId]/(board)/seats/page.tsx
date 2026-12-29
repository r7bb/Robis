'use client';

import { SeatsView } from '../../../../../features/seats/seats-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Seats: the roles the group fills each term, who holds each now, and when their term ends. */
export default function SeatsPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.seats')} lead={t('seats.lead')}>
      <SeatsView workspaceId={workspaceId} />
    </PageFrame>
  );
}
