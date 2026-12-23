'use client';

import type { Role } from '@robis/shared';
import Link from 'next/link';
import type { RefObject } from 'react';
import { Kbd } from '../../components/ui/kbd.tsx';
import { planHref } from '../../lib/links.ts';
import { may } from '../../lib/permissions.ts';
import { TemplatesPanel } from '../templates/templates-panel.tsx';
import { TriageLink } from '../triage/triage-link.tsx';
import { ROW_OF_TOOLS, TOOL_BUTTON } from './board-classes.ts';
import { ExportTime } from './export-time.tsx';
import { RepeatsPanel } from './repeats-panel.tsx';
import { SaveBoardTemplate } from './save-board-template.tsx';
import { WatchBoard } from './watch-board.tsx';

/**
 * The board's own actions, in one row above its columns: the everyday ones
 * first (Triage, Select issues, Watch), then the rarer ones. It starts at the
 * board's text edge and wraps from there, so on a phone it reads as one
 * block rather than words scattered to the right. The row is the anchor of
 * the panels its buttons open, so they stay on the screen wherever the
 * button has wrapped to.
 */
export function BoardToolbar({
  workspaceId,
  projectId,
  project,
  role,
  boardName,
  selecting,
  onToggleSelecting,
  selectToggle,
  onShowShortcuts,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  project: { triageEnabled: boolean; triagePending: number } | undefined;
  role: Role | undefined;
  boardName: string;
  selecting: boolean;
  onToggleSelecting: () => void;
  /** Where focus goes back to once a bulk change is done. */
  selectToggle: RefObject<HTMLButtonElement | null>;
  onShowShortcuts: () => void;
}) {
  const canCreate = may(role, 'newIssue');
  const canEdit = may(role, 'editIssue');
  return (
    // Small words on the row itself too, so a button that is not a flex box sits on the same line.
    <div className={`relative mt-2 text-xs ${ROW_OF_TOOLS}`}>
      <TriageLink
        workspaceId={workspaceId}
        projectId={projectId}
        project={project}
        canSwitch={canEdit}
        canRead={canCreate}
      />
      {canEdit && (
        <button
          type="button"
          ref={selectToggle}
          aria-pressed={selecting}
          onClick={onToggleSelecting}
          className={TOOL_BUTTON}
        >
          {selecting ? 'Done selecting' : 'Select issues'}
        </button>
      )}
      {canCreate && (
        <Link
          href={`/workspaces/${workspaceId}/projects/${projectId}/import`}
          className={TOOL_BUTTON}
        >
          Import
        </Link>
      )}
      {canCreate && (
        <Link href={planHref(workspaceId, projectId)} className={TOOL_BUTTON}>
          Plan a project
        </Link>
      )}
      <WatchBoard workspaceId={workspaceId} projectId={projectId} />
      <TemplatesPanel workspaceId={workspaceId} projectId={projectId} role={role} />
      <RepeatsPanel workspaceId={workspaceId} projectId={projectId} allowed={canCreate} />
      <ExportTime workspaceId={workspaceId} projectId={projectId} boardName={boardName} />
      <SaveBoardTemplate
        workspaceId={workspaceId}
        projectId={projectId}
        boardName={boardName}
        allowed={may(role, 'newBoard')}
      />
      {/* Keys a touch screen does not have: not offered there. */}
      <button
        type="button"
        onClick={onShowShortcuts}
        aria-keyshortcuts="?"
        className={`${TOOL_BUTTON} [@media(pointer:coarse)]:hidden`}
      >
        {/* The keycap is seen, not read: the name stays the word on the button. */}
        Shortcuts{' '}
        <span aria-hidden="true" className="inline-flex">
          <Kbd>?</Kbd>
        </span>
      </button>
    </div>
  );
}
