'use client';

import { LockSimpleIcon } from '@phosphor-icons/react';
import { BOARD_SORTS, type BoardFilter, type BoardLayout, type Role } from '@robis/shared';
import { type ReactNode, type RefObject, useId, useState } from 'react';
import { SyncStatus } from '../../components/sync-status.tsx';
import { TintMark } from '../../components/ui/tint-mark.tsx';
import { isFiltered, withField } from '../../lib/board-filter.ts';
import { type BoardSort, sortName } from '../../lib/board-sort.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { may } from '../../lib/permissions.ts';
import { CycleChip, CycleDetails } from '../cycles/cycle-bar.tsx';
import { DescriptionForm } from './board-about.tsx';
import { TOOL_BUTTON } from './board-classes.ts';
import { BoardFilters } from './board-filters.tsx';
import { BoardToolbar, focusBoardActions } from './board-toolbar.tsx';
import type { BoardView } from './board-view.ts';
import { NewIssueForm } from './new-issue-form.tsx';
import { ViewSwitch } from './view-switch.tsx';

type Project = Parameters<typeof BoardToolbar>[0]['project'] & {
  name: string;
  description?: string | null;
  /** Read only by the people added to it (private boards). */
  private?: boolean;
};

/**
 * A board's header in two rows (UI review, finding 5), so the first card
 * starts high on the screen:
 *
 * 1. its name (what it is for in the name's hint), a dot for Synced, and
 *    the view switch (under the name on a phone);
 * 2. the add box, Mine, Filter and Order, the cycle as a chip, and one More
 *    menu for everything else (Triage, Select issues, Watch, Favourite, the
 *    description and the rarer actions).
 *
 * On a phone the add box gives way to the lime New button at the top, which
 * opens on this board, so the second row is Mine, Filter and Order; an empty
 * board keeps it, with nothing else to show.
 */
export function BoardHeader({
  workspaceId,
  projectId,
  project,
  projectName,
  role,
  sync,
  view,
  onView,
  between,
  compose,
  filter,
  onFilter,
  layout,
  onPickView,
  sort,
  onSort,
  labels,
  counts,
  selection,
  actions,
}: {
  workspaceId: string;
  projectId: string;
  project: Project | undefined;
  /** Its name, or "This board" while the list loads. */
  projectName: string;
  role: Role | undefined;
  /** Reaching the server, and how many changes wait to be sent. */
  sync: { online: boolean; pending: number };
  view: BoardView;
  onView: (next: BoardView) => void;
  /** Shown between the rows: notes for this board (a demo's second window, a guest's suggestion). */
  between?: ReactNode;
  /** The add box's state, kept by the board (the palette's New issue jumps to it). */
  compose: Omit<Parameters<typeof NewIssueForm>[0], 'workspaceId' | 'role' | 'projectId'>;
  filter: BoardFilter;
  onFilter: (next: BoardFilter) => void;
  /** How the board is laid out now, which a view saved here keeps. */
  layout: BoardLayout;
  onPickView: (filter: BoardFilter, layout: BoardLayout) => void;
  sort: BoardSort;
  onSort: (next: BoardSort) => void;
  labels: readonly { id: string; name: string }[];
  /** Cards shown, of all, for the line saying what a filter leaves; and whether the board has none. */
  /** Cards shown and on the board; `loaded` once the board's cards have arrived. */
  counts: { shown: number; total: number; loaded: boolean };
  selection: {
    on: boolean;
    toggle: () => void;
    /** Where focus goes once a bulk change is done: Done selecting, in the row while selecting. */
    button: RefObject<HTMLButtonElement | null>;
  };
  /** What the More menu's own entries open above the board. */
  actions: Pick<
    Parameters<typeof BoardToolbar>[0],
    | 'onShowShortcuts'
    | 'onPlanCycle'
    | 'onOpenMilestones'
    | 'onWriteUpdate'
    | 'onOpenDependencies'
    | 'onOpenHill'
    | 'onRewind'
  > & {
    /** Whether the form for a new cycle is open, and its end. */
    planningCycle: boolean;
    onPlanned: () => void;
  };
}) {
  const { t } = useT();
  const [describing, setDescribing] = useState(false);
  const [cycleOpen, setCycleOpen] = useState(false);
  const cycleId = useId();
  const descriptionId = useId();
  const description = project?.description?.trim() || null;
  const canEdit = may(role, 'editIssue');
  const cycle = {
    open: cycleOpen,
    onToggle: () => setCycleOpen((was) => !was),
    controls: cycleId,
    showingOnly: filter.cycleId,
  };
  const onCycleOnly = (cycleId: string | undefined) =>
    onFilter(withField(filter, 'cycleId', cycleId ?? ''));

  return (
    <>
      {/* On a phone the name has the row to itself and the view switch sits
          under it, so a long name is not cut to a few letters (UI review 3). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 grow basis-full items-center gap-2.5 sm:basis-0">
          {/* Its colour from the id, so it holds still while the name loads. */}
          <TintMark id={projectId} name={project?.name} />
          <h1
            // What the board is for, on hover and read aloud with the name.
            title={description ?? projectName}
            aria-describedby={description ? descriptionId : undefined}
            className="min-w-0 truncate text-lg font-medium tracking-tight text-content"
          >
            {projectName}
          </h1>
          {project?.private ? (
            <span className="shrink-0 text-faint" title={t('board.privateMark')}>
              <LockSimpleIcon aria-hidden size={14} />
              <span className="sr-only">{t('board.privateMark')}</span>
            </span>
          ) : null}
          {description ? (
            <p id={descriptionId} hidden>
              {description}
            </p>
          ) : null}
          <SyncMark online={sync.online} pending={sync.pending} />
        </div>
        <ViewSwitch view={view} onChange={onView} />
      </div>
      {describing ? (
        <DescriptionForm
          workspaceId={workspaceId}
          projectId={projectId}
          description={project?.description}
          onDone={() => {
            setDescribing(false);
            requestAnimationFrame(focusBoardActions);
          }}
        />
      ) : null}

      {between}

      {/* The second row: add, narrow and order the board, its cycle, then More.
          The filter panel hangs from this row. */}
      <div className="relative mt-3 flex flex-wrap items-start gap-2">
        <NewIssueForm
          workspaceId={workspaceId}
          role={role}
          projectId={projectId}
          {...compose}
          onPhone={counts.loaded && counts.total === 0}
        />
        <BoardFilters
          workspaceId={workspaceId}
          projectId={projectId}
          filter={filter}
          onChange={onFilter}
          layout={layout}
          onPickView={onPickView}
          canEdit={may(role, 'saveView')}
          labels={labels}
        >
          {/* The table sorts by its headers, and the timeline by day. */}
          <SortChoice sort={sort} onChange={onSort} hidden={view !== 'board'} />
          <CycleChip workspaceId={workspaceId} projectId={projectId} {...cycle} />
          {selection.on ? (
            <button
              type="button"
              ref={selection.button}
              aria-pressed="true"
              onClick={() => {
                selection.toggle();
                requestAnimationFrame(focusBoardActions);
              }}
              className={TOOL_BUTTON}
            >
              {t('board.doneSelecting')}
            </button>
          ) : null}
        </BoardFilters>
        <BoardToolbar
          workspaceId={workspaceId}
          projectId={projectId}
          project={project}
          role={role}
          boardName={projectName}
          selecting={selection.on}
          onToggleSelecting={selection.toggle}
          described={description !== null}
          onEditDescription={() => setDescribing(true)}
          cycle={cycle}
          {...actions}
        />
      </div>
      <FilterSummary filter={filter} shown={counts.shown} total={counts.total} />

      <CycleDetails
        id={cycleId}
        workspaceId={workspaceId}
        projectId={projectId}
        open={cycleOpen}
        canPlan={canEdit}
        canStartRetro={may(role, 'editIssue')}
        showingOnly={filter.cycleId}
        onShowOnly={onCycleOnly}
        planning={actions.planningCycle}
        onPlanned={actions.onPlanned}
      />
    </>
  );
}

/**
 * Synced as a quiet dot beside the name, said aloud and on hover; offline,
 * or with changes waiting to be sent, the full words, as trust needs them.
 */
function SyncMark({ online, pending }: { online: boolean; pending: number }) {
  const { t } = useT();
  if (!online || pending > 0) return <SyncStatus online={online} pending={pending} />;
  return (
    <span
      title={t('sync.synced')}
      data-sync-dot=""
      className="size-1.5 shrink-0 rounded-full bg-emerald-400 [[data-scheme=light]_&]:bg-emerald-700"
    >
      <span className="sr-only">{t('sync.synced')}</span>
    </span>
  );
}

/** What a filter leaves showing, said once; nothing when there is no filter. */
function filterSummary(
  filter: BoardFilter,
  shown: number,
  total: number,
  { t, plural }: Pick<ReturnType<typeof useT>, 't' | 'plural'>,
): string {
  if (!isFiltered(filter)) return '';
  if (shown === 0) return t('board.noMatch');
  return plural('board.showing', total, { shown, total });
}

/**
 * Under the row of controls, what the filter leaves showing. Always mounted,
 * so a change of count is announced, not just shown; with no filter it is
 * empty and takes no room.
 */
function FilterSummary({
  filter,
  shown,
  total,
}: {
  filter: BoardFilter;
  shown: number;
  total: number;
}) {
  const words = useT();
  const said = filterSummary(filter, shown, total, words);
  return (
    <p className={`text-xs text-faint ${said ? 'mt-2' : ''}`} aria-live="polite">
      {said}
    </p>
  );
}

/** How the columns are ordered, and, when sorted, why cards cannot be dragged. */
function SortChoice({
  sort,
  onChange,
  hidden,
}: {
  sort: BoardSort;
  onChange: (next: BoardSort) => void;
  /** Shown as a table or a timeline, whose own orders stand in for it. */
  hidden: boolean;
}) {
  const { t, locale } = useT();
  if (hidden) return null;
  // After Mine and Filter. On a phone the word is read, not shown, and the
  // list is held narrower than its longest choice, so Mine, Filter, Order
  // and More share one line.
  return (
    <>
      <label className="flex items-center gap-2 text-sm text-muted sm:text-xs">
        <span className="sr-only md:not-sr-only">{t('board.order')}</span>
        <select
          value={sort}
          onChange={(event) => onChange(event.target.value as BoardSort)}
          className="h-11 max-w-32 rounded-full border border-line bg-raised px-3.5 text-sm text-content shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:h-8 sm:px-3 sm:text-xs md:max-w-none"
        >
          {BOARD_SORTS.map((option) => (
            <option key={option} value={option}>
              {sortName(option, locale)}
            </option>
          ))}
        </select>
      </label>
      {sort === 'manual' ? null : (
        <span className="basis-full text-right text-xs text-faint">
          {t('board.sortedBy', { sort: sortName(sort, locale).toLowerCase() })}
        </span>
      )}
    </>
  );
}
