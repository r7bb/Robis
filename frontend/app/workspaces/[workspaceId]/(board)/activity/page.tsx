'use client';

import { can } from '@robis/shared';
import Link from 'next/link';
import { ActivityFeed } from '../../../../../components/activity-feed.tsx';
import { PageFrame, useWorkspaceRole } from '../../../../../features/workspace/page-frame.tsx';
import { useT } from '../../../../../lib/i18n/locale-context.tsx';

/** What has changed across the workspace, newest first. */
export default function ActivityPage() {
  const { workspaceId, role } = useWorkspaceRole();
  const { t } = useT();

  return (
    <PageFrame title={t('nav.activity')} lead={t('activity.lead')}>
      {role && can(role, 'audit:read') ? (
        <Link
          href={`/workspaces/${workspaceId}/security`}
          className="inline-block rounded-md text-sm text-accent-soft underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('activity.fullTrail')}
        </Link>
      ) : null}
      <ActivityFeed workspaceId={workspaceId} />
    </PageFrame>
  );
}
