'use client';

import type { ResolveTargets, Role } from '@robis/shared';
import Link from 'next/link';
import { OverflowBar } from '../../components/overflow-bar.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { importHref, planHref, reportHref } from '../../lib/links.ts';
import { may } from '../../lib/permissions.ts';
import { type AutoCycleSettings, AutoCyclesPanel } from '../cycles/auto-cycles-panel.tsx';
import { CycleChip } from '../cycles/cycle-bar.tsx';
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx';
import { IdeasPanel } from '../ideas/ideas-panel.tsx';
import { BoardTypesPanel } from '../issue-types/board-types-panel.tsx';
import { TemplatesPanel } from '../templates/templates-panel.tsx';
import { TriageLink } from '../triage/triage-link.tsx';
import { ApprovalPanel } from './approval-panel.tsx';
import { AutoClosePanel } from './auto-close-panel.tsx';
import { EditDescription } from './board-about.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { BoardPeoplePanel } from './board-people-panel.tsx';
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

/** The id the More button carries, so focus can come back to it (a bulk change done, the description saved). */
const BOARD_ACTIONS = 'data-board-actions';

/** Focus the board's More button, where focus goes once something it opened is done with. */
export function focusBoardActions() {
  document.querySelector<HTMLElement>(`[${BOARD_ACTIONS}] button[aria-haspopup="menu"]`)?.focus();
}

/**
 * The board's own actions, all in one More menu at the end of its row of
 * controls (UI review, finding 5): Triage, Select issues, Watch, Favourite
 * and the description first, then the rarer ones. Each slot is always a
 * component, drawing nothing when it is not yours to use. The panels these
 * open are dialogs, so they show from the menu as well. On a phone the
 * menu also holds the cycle, whose chip is left out of the row there.
 */
export function BoardToolbar({
  workspaceId,
  projectId,
  project,
  role,
  boardName,
  selecting,
  onToggleSelecting,
  onShowShortcuts,
  onPlanCycle,
  onOpenMilestones,
  onWriteUpdate,
  onOpenDependencies,
  onOpenHill,
  onRewind,
  described,
  onEditDescription,
  cycle,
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
  /** Shows the board as it was at a past moment, with a timeline to move through (Rewind). */
  onRewind: () => void;
  /** Whether the board has words saying what it is for. */
  described: boolean;
  /** Opens the box under the board's name to write them. */
  onEditDescription: () => void;
  /** The cycle's details, which its entry opens on a phone (see CycleChip). */
  cycle: { open: boolean; onToggle: () => void; controls: string; showingOnly: string | undefined };
}) {
  const { t } = useT();
  const canCreate = may(role, 'newIssue');
  const canEdit = may(role, 'editIssue');
  const attribute = { [BOARD_ACTIONS]: '' };
  return (
    // Only More shows; on a phone it is a thumb's size, as the pills beside it are.
    <div
      {...attribute}
      className="ml-auto flex shrink-0 items-center self-center text-xs [@media(max-width:767px)]:[&_button[aria-haspopup=menu]]:size-11"
    >
      <OverflowBar label={t('board.actions')} moreLabel={t('board.moreActions')} atMost={0}>
        <TriageLink
          workspaceId={workspaceId}
          projectId={projectId}
          project={project}
          canSwitch={canEdit}
          canRead={canCreate}
        />
        <SelectIssues allowed={canEdit} selecting={selecting} onToggle={onToggleSelecting} />
        <WatchBoard workspaceId={workspaceId} projectId={projectId} />
        <BoardPeoplePanel
          workspaceId={workspaceId}
          projectId={projectId}
          allowed={role !== undefined}
        />
        <FavouriteToggle workspaceId={workspaceId} kind="project" targetId={projectId} />
        <EditDescription
          allowed={may(role, 'describeBoard')}
          described={described}
          onEdit={onEditDescription}
        />
        <CycleChip
          workspaceId={workspaceId}
          projectId={projectId}
          variant="menu"
          open={cycle.open}
          onToggle={cycle.onToggle}
          controls={cycle.controls}
          showingOnly={cycle.showingOnly}
        />
        <BoardLink allowed={canCreate} href={importHref(workspaceId, projectId)}>
          {t('board.import')}
        </BoardLink>
        <BoardLink allowed={canCreate} href={planHref(workspaceId, projectId)}>
          {t('board.planProject')}
        </BoardLink>
        <BoardLink allowed={role !== undefined} href={reportHref(workspaceId, projectId)}>
          {t('report.menu')}
        </BoardLink>
        <PlainAction allowed={role !== undefined} onPress={onRewind}>
          {t('board.rewind')}
        </PlainAction>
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

/** Select issues, or Done selecting; while selecting, the row shows Done selecting too (board-header.tsx). */
function SelectIssues({
  allowed,
  selecting,
  onToggle,
}: {
  allowed: boolean;
  selecting: boolean;
  onToggle: () => void;
}) {
  const { t } = useT();
  if (!allowed) return null;
  return (
    <button type="button" aria-pressed={selecting} onClick={onToggle} className={TOOL_BUTTON}>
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
