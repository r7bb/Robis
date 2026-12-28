'use client';

import { ContributionView } from '../../../../../features/contribution/contribution-view.tsx';
import { CourseAnswerCard } from '../../../../../features/course/course-consent.tsx';
import { CourseLinkCard } from '../../../../../features/course/course-link.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** What someone did here over a period, counted, never scored (contribution records, C3). */
export default function ContributionPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();
  return (
    <PageFrame title={t('nav.contribution')} lead={t('contribution.lead')}>
      {role ? <CourseAnswerCard workspaceId={workspaceId} /> : null}
      {role ? (
        <div className="mb-6">
          <CourseLinkCard workspaceId={workspaceId} />
        </div>
      ) : null}
      {role ? <ContributionView workspaceId={workspaceId} role={role} /> : null}
    </PageFrame>
  );
}
