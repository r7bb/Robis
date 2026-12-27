'use client';

import type { ResolveTargets, Role } from '@robis/shared';
import Link from 'next/link';
import type { RefObject } from 'react';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { importHref, planHref } from '../../lib/links.ts';
import { may } from '../../lib/permissions.ts';
import { type AutoCycleSettings, AutoCyclesPanel } from '../cycles/auto-cycles-panel.tsx';
import { IdeasPanel } from '../ideas/ideas-panel.tsx';
import { BoardTypesPanel } from '../issue-types/board-types-panel.tsx';
import { TemplatesPanel } from '../templates/templates-panel.tsx';
import { TriageLink } from '../triage/triage-link.tsx';
import { ApprovalPanel } from './approval-panel.tsx';
import { AutoClosePanel } from './auto-close-panel.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { CloseParentPanel } from './close-parent-panel.tsx';
import { DeleteBoard } from './delete-board.tsx';
import { EmailInPanel } from './email-in-panel.tsx';
import { EstimateScalePanel } from './estimate-scale-panel.tsx';
import { ExportTime } from './export-time.tsx';
import { FieldsPanel } from './fields-panel.tsx';
import { RepeatsPanel } from './repeats-panel.tsx';
import { ResponseTimesPanel } from './response-times-panel.tsx';
import { SaveBoardTemplate } from './save-board-template.tsx';
import { StatesPanel } from './states-panel.tsx';
import { WatchBoard } from './watch-board.tsx';

/** The everyday actions that show in the row: Triage, Select issues and Watch. */
const IN_THE_ROW = 3;
/**
 * Triage and Select issues never fold away: once a bulk change is done,
 * focus goes back to Select issues, which must be on the screen to take it.
 */
const NEVER_FOLDED = 2;

/**
 * The board's own actions, at the end of its row of controls: the everyday
 * ones (Triage, Select issues, Watch) in the row, the rarer ones under More.
 * Each slot is always a component, drawing nothing when it is not yours to
 * use, so the everyday three keep their places whatever your role. The
 * panels these open are dialogs, so they show from under More as well.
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
  onPlanCycle,
  onOpenMilestones,
  onWriteUpdate,
  onOpenDependencies,
  onOpenHill,
}: {
  workspaceId: string;
  projectId: string;
  /** As the workspace's list has it; undefined while that loads. */
  project:
    | ({
        triageEnabled: boolean;
        triagePending: number;
        closeParentWhenDone: boolean;
        autoCloseAfterDays: number | null;
        autoCloseOlderToo: boolean;
        estimateScale: string;
        resolveTargets: ResolveTargets | null;
        requireApproval: boolean;
        approverIds: string[];
      } & AutoCycleSettings)
    | undefined;
  role: Role | undefined;
  boardName: string;
  selecting: boolean;
  onToggleSelecting: () => void;
  /** Where focus goes back to once a bulk change is done. */
  selectToggle: RefObject<HTMLButtonElement | null>;
  onShowShortcuts: () => void;
  /** Opens the form for a new cycle, above the board. */
  onPlanCycle: () => void;
  /** Opens the board's milestones, above it, to add or change them. */
  onOpenMilestones: () => void;
  /** Opens the board's written updates, to write one. */
  onWriteUpdate: () => void;
  /** Opens the boards this one waits on and holds up, to add or remove them. */
  onOpenDependencies: () => void;
  /** Opens the board's hill chart, above it, to read or move its dots. */
  onOpenHill: () => void;
}) {
  const { t } = useT();
  const canCreate = may(role, 'newIssue');
  const canEdit = may(role, 'editIssue');
  return (
    // Its own line on a phone; beside the filters from a small screen up,
    // wrapping under them before it would squeeze its everyday actions.
    <div className="flex min-w-48 flex-1 basis-full text-xs sm:min-h-8 sm:basis-0">
      <OverflowBar
        label={t('board.actions')}
        moreLabel={t('board.moreActions')}
        atMost={IN_THE_ROW}
        pinned={NEVER_FOLDED}
      >
        <TriageLink
          workspaceId={workspaceId}
          projectId={projectId}
          project={project}
          canSwitch={canEdit}
          canRead={canCreate}
        />
        <SelectIssues
          allowed={canEdit}
          selecting={selecting}
          onToggle={onToggleSelecting}
          button={selectToggle}
        />
        <WatchBoard workspaceId={workspaceId} projectId={projectId} />
        <BoardLink allowed={canCreate} href={importHref(workspaceId, projectId)}>
          {t('board.import')}
        </BoardLink>
        <BoardLink allowed={canCreate} href={planHref(workspaceId, projectId)}>
          {t('board.planProject')}
        </BoardLink>
        <TemplatesPanel workspaceId={workspaceId} projectId={projectId} role={role} />
        <RepeatsPanel workspaceId={workspaceId} projectId={projectId} allowed={canCreate} />
        <StatesPanel
          workspaceId={workspaceId}
          projectId={projectId}
          allowed={may(role, 'setBoardRules')}
        />
        <FieldsPanel
          workspaceId={workspaceId}
          projectId={projectId}
          allowed={may(role, 'setBoardRules')}
        />
        <BoardTypesPanel
          workspaceId={workspaceId}
          projectId={projectId}
          allowed={may(role, 'setBoardRules')}
        />
        <CloseParentPanel
          workspaceId={workspaceId}
          projectId={projectId}
          on={project?.closeParentWhenDone}
          allowed={may(role, 'setBoardRules')}
        />
        <ApprovalPanel
          workspaceId={workspaceId}
          projectId={projectId}
          setting={project}
          allowed={may(role, 'setApproval')}
        />
        <AutoClosePanel
          workspaceId={workspaceId}
          projectId={projectId}
          afterDays={project?.autoCloseAfterDays}
          olderToo={project?.autoCloseOlderToo ?? false}
          allowed={may(role, 'setBoardRules')}
        />
        <EmailInPanel
          workspaceId={workspaceId}
          projectId={projectId}
          allowed={may(role, 'setEmailIn')}
        />
        <EstimateScalePanel
          workspaceId={workspaceId}
          projectId={projectId}
          scale={project?.estimateScale}
          allowed={may(role, 'setBoardRules')}
        />
        <ResponseTimesPanel
          workspaceId={workspaceId}
          projectId={projectId}
          targets={project?.resolveTargets}
          allowed={may(role, 'setBoardRules')}
        />
        <IdeasPanel
          workspaceId={workspaceId}
          projectId={projectId}
          role={role}
          triageOn={project?.triageEnabled}
        />
        <ExportTime workspaceId={workspaceId} projectId={projectId} boardName={boardName} />
        <SaveBoardTemplate
          workspaceId={workspaceId}
          projectId={projectId}
          boardName={boardName}
          allowed={may(role, 'newBoard')}
        />
        <PlainAction allowed={canEdit} onPress={onPlanCycle}>
          {t('board.planCycle')}
        </PlainAction>
        <AutoCyclesPanel
          workspaceId={workspaceId}
          projectId={projectId}
          settings={project}
          allowed={may(role, 'setBoardRules')}
        />
        <PlainAction allowed={canEdit} onPress={onOpenMilestones}>
          {t('board.milestones')}
        </PlainAction>
        <PlainAction allowed={may(role, 'writeUpdate')} onPress={onWriteUpdate}>
          {t('board.writeUpdate')}
        </PlainAction>
        <PlainAction allowed={may(role, 'linkBoards')} onPress={onOpenDependencies}>
          {t('board.dependencies')}
        </PlainAction>
        <PlainAction allowed={role !== undefined} onPress={onOpenHill}>
          {t('board.hill')}
        </PlainAction>
        <ShortcutsButton onPress={onShowShortcuts} />
        <DeleteBoard workspaceId={workspaceId} projectId={projectId} name={boardName} role={role} />
      </OverflowBar>
    </div>
  );
}

/** Select issues, or Done selecting: where focus goes back to after a bulk change. */
function SelectIssues({
  allowed,
  selecting,
  onToggle,
  button,
}: {
  allowed: boolean;
  selecting: boolean;
  onToggle: () => void;
  button: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useT();
  if (!allowed) return null;
  return (
    <button
      type="button"
      ref={button}
      aria-pressed={selecting}
      onClick={onToggle}
      className={TOOL_BUTTON}
    >
      {t(selecting ? 'board.doneSelecting' : 'board.selectIssues')}
    </button>
  );
}

/** A page of the board's own (Import, Plan a project), for those who may add issues. */
function BoardLink({
  allowed,
  href,
  children,
}: {
  allowed: boolean;
  href: string;
  children: string;
}) {
  if (!allowed) return null;
  return (
    <Link href={href} className={TOOL_BUTTON}>
      {children}
    </Link>
  );
}

/** An action that opens something kept by the board itself (Plan a cycle, Write an update). */
function PlainAction({
  allowed,
  onPress,
  children,
}: {
  allowed: boolean;
  onPress: () => void;
  children: string;
}) {
  if (!allowed) return null;
  return (
    <button type="button" onClick={onPress} className={TOOL_BUTTON}>
      {children}
    </button>
  );
}

/** The board's keys, listed; not offered on a touch screen, which has no keys. */
function ShortcutsButton({ onPress }: { onPress: () => void }) {
  const { t } = useT();
  return (
    <button
      type="button"
      onClick={onPress}
      aria-keyshortcuts="?"
      data-menu-label={t('board.shortcuts')}
      className={`${TOOL_BUTTON} [@media(pointer:coarse)]:hidden`}
    >
      {/* The keycap is seen, not read: the name stays the word on the button. */}
      {t('board.shortcuts')}{' '}
      <span aria-hidden="true" className="inline-flex">
        <Kbd>?</Kbd>
      </span>
    </button>
  );
}
