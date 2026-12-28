'use client';

import { can, contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { EmptyView } from '../../../../components/empty-view.tsx';
import { ProjectsPanel } from '../../../../features/workspace/panels.tsx';
import { call } from '../../../../lib/api.ts';
import { useT } from '../../../../lib/i18n/locale-context.tsx';
import { boardToOpen, lastBoard } from '../../../../lib/last-board.ts';
import { boardHref } from '../../../../lib/links.ts';
import { usePageTitle } from '../../../../lib/page-title.ts';
import { workspaceQuery } from '../../../../lib/workspace-query.ts';

/**
 * Coming into a workspace opens a board: the one last open here, or the
 * first. The address keeps anything it was given (a room to open), for the
 * frame to read. With no projects yet, the middle says what a board is and
 * offers to make the first (C5).
 */
export default function WorkspacePage() {
  const { t } = useT();
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const router = useRouter();

  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const target = projects.data ? boardToOpen(projects.data.projects, lastBoard(workspaceId)) : null;
  // Named only when there is no board to open; otherwise the board names it.
  usePageTitle(projects.isSuccess && !target ? t('empty.boards') : null);

  useEffect(() => {
    if (!target) return;
    router.replace(`${boardHref(workspaceId, target)}${window.location.search}`, { scroll: false });
  }, [target, workspaceId, router]);

  const role = workspace.data?.workspace.role;
  if (projects.isError) {
    return (
      <p role="alert" className="px-6 py-16 text-center text-sm text-muted">
        {t('boards.loadFailed')}
      </p>
    );
  }
  if (!projects.isSuccess || target || !role) return null;

  return (
    <div className="mx-auto max-w-md space-y-4 px-6 py-16">
      <h1 className="sr-only">{t('empty.boards')}</h1>
      <EmptyView view="boards" workspaceId={workspaceId} canFill={can(role, 'project:create')} />
      <ProjectsPanel workspaceId={workspaceId} role={role} />
    </div>
  );
}
