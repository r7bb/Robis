'use client';

import { useParams } from 'next/navigation';
import { TriageView } from '../../../../../../../features/triage/triage-view.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../../../lib/i18n/locale-context.tsx';

/** A board's triage inbox: work from outside, waiting for someone to decide. */
export default function TriagePage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { projectId } = useParams<{ projectId: string }>();
  const { t } = useT();
  return (
    <PageFrame wide title={t('triage.title')} lead={t('triage.lead')}>
      <TriageView workspaceId={workspaceId} projectId={projectId} role={role} />
    </PageFrame>
  );
}
