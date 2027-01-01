'use client';

import { useQuery } from '@tanstack/react-query';
import { useParams } from 'next/navigation';
import type { ReactNode } from 'react';
import { usePageTitle } from '../../lib/page-title.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';

/** The workspace and the caller's role there, for a page in the middle. */
export function useWorkspaceRole() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  return { workspaceId, role: workspace.data?.workspace.role };
}

/** A page in the middle of the workspace: a title, a line on what it is, and the page. */
export function PageFrame({
  title,
  lead,
  children,
  wide = false,
  tabs,
  tabTitle,
}: {
  title: string;
  lead: string;
  children: ReactNode;
  /** For a page that is a grid, such as the week: the room it needs. */
  wide?: boolean;
  /** Pages beside this one under the same heading, as tabs under the lead (page-tabs.tsx). */
  tabs?: ReactNode;
  /**
   * For a tab that keeps its set's heading (Calendar under Meetings): its
   * own name, put first in the browser tab's title so the tabs are told
   * apart there ("Calendar · Meetings · Robis").
   */
  tabTitle?: string;
}) {
  usePageTitle(tabTitle, title);
  return (
    <div
      className={`mx-auto w-full px-4 pb-10 pt-6 sm:px-6 sm:pt-8 ${wide ? 'max-w-6xl' : 'max-w-3xl'}`}
    >
      <h1 className="text-balance text-xl font-semibold tracking-tight text-content">{title}</h1>
      <p className="mt-1.5 max-w-[65ch] text-pretty text-sm leading-relaxed text-muted">{lead}</p>
      {tabs ? <div className="mt-5">{tabs}</div> : null}
      <div className={tabs ? 'mt-6' : 'mt-7'}>{children}</div>
    </div>
  );
}
