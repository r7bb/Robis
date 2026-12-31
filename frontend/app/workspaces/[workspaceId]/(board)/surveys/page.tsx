'use client';

import { SurveysView } from '../../../../../features/surveys/surveys-view.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Surveys: a board's self-evaluation and the like, answered without names, read as totals. */
export default function SurveysPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.surveys')} lead={t('surveys.lead')}>
      <SurveysView workspaceId={workspaceId} role={role} />
    </PageFrame>
  );
}
