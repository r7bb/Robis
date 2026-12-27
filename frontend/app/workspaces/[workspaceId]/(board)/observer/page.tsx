'use client';

import { ObserverView } from '../../../../../features/course/observer-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** A course's observer reads the team's records here, as counts (D5). */
export default function ObserverPage() {
  const { workspaceId } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('observer.title')} lead={t('observer.lead')}>
      <ObserverView workspaceId={workspaceId} />
    </PageFrame>
  );
}
