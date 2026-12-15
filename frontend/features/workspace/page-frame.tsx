'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { call } from '../../lib/api.ts';
import { usePageTitle } from '../../lib/page-title.ts';

/** The workspace and the caller's role there, for a page in the middle. */
export function useWorkspaceRole() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
  });
  return { workspaceId, role: workspace.data?.workspace.role };
}

/** A page in the middle of the workspace: a title, a line on what it is, and the page. */
export function PageFrame({
  title,
  lead,
  children,
  wide = false,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  /** For a page that is a grid, such as the week: the room it needs. */
  wide?: boolean;
}) {
  usePageTitle(title);
  return (
    <div
      className={`mx-auto w-full px-4 pb-10 pt-6 sm:px-6 sm:pt-8 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}
    >
      <h1 className="text-balance text-xl font-semibold tracking-tight text-content">{title}</h1>
      <p className="mt-1.5 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">{lead}</p>
      <div className="mt-7">{children}</div>
    </div>
  );
}
