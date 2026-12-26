'use client';

import { can } from '@robis/shared';
import { useParams, useSearchParams } from 'next/navigation';
import { PlanWizard } from '../../../../../../../features/plans/plan-wizard.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../../../lib/i18n/locale-context.tsx';

/** The longest description carried in from a link (Sapha's "plan a … app"). */
const CARRIED_MAX = 2000;

/** Plan a project on this board: a drafted plan, reviewed, then filed as issues. */
export default function PlanPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { projectId } = useParams<{ projectId: string }>();
  const about = useSearchParams().get('about')?.slice(0, CARRIED_MAX) ?? '';
  const { t } = useT();
  return (
    <PageFrame title={t('plan.title')} lead={t('plan.lead')}>
      {role && !can(role, 'issue:create') ? (
        <p className="text-sm text-muted">{t('plan.membersOnly')}</p>
      ) : (
        <PlanWizard workspaceId={workspaceId} projectId={projectId} initialDescription={about} />
      )}
    </PageFrame>
  );
}
