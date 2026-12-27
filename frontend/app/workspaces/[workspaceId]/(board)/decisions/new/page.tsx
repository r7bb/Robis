'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { NewDecision } from '../../../../../../features/decisions/new-decision.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../../lib/i18n/locale-context.tsx';

/**
 * Propose a decision, from a source (`?from=message:<id>`) or as a
 * correction of a decided one (`?supersede=<id>` or `?reverse=<id>`).
 */
export default function NewDecisionPage() {
  const { t } = useT();
  return (
    <PageFrame title={t('decision.newTitle')} lead={t('decision.newLead')}>
      <Suspense fallback={null}>
        <FromParams />
      </Suspense>
    </PageFrame>
  );
}

function FromParams() {
  const { workspaceId, role } = useWorkspaceRole();
  const search = useSearchParams();
  return (
    <NewDecision
      workspaceId={workspaceId}
      role={role}
      from={search.get('from')}
      supersede={search.get('supersede')}
      reverse={search.get('reverse')}
    />
  );
}
