'use client';

import { can } from '@robis/shared';
import { useParams } from 'next/navigation';
import { ImportView } from '../../../../../../../features/imports/import-view.tsx';
import {
  PageFrame,
  useWorkspaceRole,
} from '../../../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../../../lib/i18n/locale-context.tsx';

/** Import issues into this board (C6), from a CSV file, a Robis export or GitHub. */
export default function ImportPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { projectId } = useParams<{ projectId: string }>();
  const { t } = useT();
  return (
    <PageFrame title={t('importPage.title')} lead={t('importPage.lead')}>
      {role && !can(role, 'project:update') ? (
        <p className="text-sm text-muted">{t('importPage.membersOnly')}</p>
      ) : (
        <ImportView workspaceId={workspaceId} projectId={projectId} />
      )}
    </PageFrame>
  );
}
