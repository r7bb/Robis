'use client';

import { CheckinPracticeView } from '../../../../../../features/checkins/checkin-practice-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';

/** Rater practice: three made-up teammates, before a first real check in. */
export default function CheckinPracticePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('checkins.practice.title')} lead={t('checkins.practice.lead')}>
      {role ? <CheckinPracticeView workspaceId={workspaceId} role={role} /> : null}
    </PageFrame>
  );
}
