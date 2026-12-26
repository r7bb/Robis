'use client';

import { can } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ErrorState } from '../../../../components/ui/primitives.tsx';
import { ActivityView } from '../../../../features/agents/activity-view.tsx';
import { useT } from '../../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../../lib/page-title.ts';
import { lastTheme, useApplyTheme } from '../../../../lib/theme.ts';
import { workspaceQuery } from '../../../../lib/workspace-query.ts';

export default function AgentsPage() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { t } = useT();
  usePageTitle(t('agentWork.title'));

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  useApplyTheme(workspace.data?.workspace.theme ?? lastTheme());

  if (workspace.isError) return <ErrorState message={(workspace.error as Error).message} />;

  const role = workspace.data?.workspace.role;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-12">
      <nav className="text-sm text-faint">
        <Link href="/workspaces" className="hover:text-muted">
          {t('agentWork.workspaces')}
        </Link>
        <span className="mx-2">/</span>
        <Link href={`/workspaces/${workspaceId}`} className="hover:text-muted">
          {workspace.data?.workspace.name ?? '…'}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-muted">{t('agents.title')}</span>
      </nav>

      <header className="mt-4">
        <h1 className="text-xl font-semibold tracking-tight text-content">
          {t('agentWork.title')}
        </h1>
        <p className="mt-1 max-w-[62ch] text-sm text-muted">{t('agentWork.lead')}</p>
      </header>

      {role === undefined ? (
        <p className="mt-6 text-sm text-faint">{t('agentWork.loading')}</p>
      ) : can(role, 'agent:manage') ? (
        <ActivityView workspaceId={workspaceId} />
      ) : (
        <p className="mt-6 rounded-lg border border-line bg-raised px-4 py-6 text-sm text-muted">
          {t('agentWork.adminsOnly')}
        </p>
      )}
    </main>
  );
}
