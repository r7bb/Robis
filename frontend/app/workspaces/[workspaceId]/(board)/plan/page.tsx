'use client';

import { useParams } from 'next/navigation';
import { PlanWeek } from '../../../../../features/time-blocks/plan-week.tsx';
import { PageFrame } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** Plan my week: when you will work on each of your issues, for your eyes only. */
export default function PlanPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useT();
  return (
    <PageFrame wide title={t('myPlan.title')} lead={t('myPlan.lead')}>
      <PlanWeek workspaceId={workspaceId} />
    </PageFrame>
  );
}
