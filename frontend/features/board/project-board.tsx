'use client';

import {
  BOARD_COLUMNS,
  BOARD_SORTS,
  type BoardColumn,
  type BoardFilter,
  type BoardLayout,
  boardColumns,
  cardFields,
  columnKeyOf,
  contracts,
  fieldsForType,
  type IssuePriority,
  type IssueStatus,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  type CSSProperties,
  type FormEvent,
  Fragment,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { EmptyView } from '../../components/empty-view.tsx';
import { SyncStatus } from '../../components/sync-status.tsx';
import { PriorityBadge } from '../../components/ui/badges.tsx';
import { ErrorState } from '../../components/ui/primitives.tsx';
import { TintMark } from '../../components/ui/tint-mark.tsx';
import { call } from '../../lib/api.ts';
import {
  filterFromParams,
  filterToQuery,
  isFiltered,
  matchesFilter,
  withField,
} from '../../lib/board-filter.ts';
import { type BoardSort, sortCards, sortFromParams, sortName } from '../../lib/board-sort.ts';
import { useEstimateScale } from '../../lib/estimate-scale.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { commentDraftBox } from '../../lib/kept-draft.ts';
import { COMPOSE_PARAM, planHref } from '../../lib/links.ts';
import { boardCommands, savedViewCommands } from '../../lib/page-commands.ts';
import { usePageTitle } from '../../lib/page-title.ts';
import { may } from '../../lib/permissions.ts';
import { useCoalesced } from '../../lib/realtime.ts';
import { concernsBoard } from '../../lib/realtime-events.ts';
import { useRememberedScroll } from '../../lib/remembered-scroll.ts';
import { edgeFade } from '../../lib/scroll-edges.ts';
import { useCoarsePointer } from '../../lib/use-coarse-pointer.ts';
import { useKeptDraftBoxes } from '../../lib/use-kept-draft.ts';
import {
  useMemberAvatars,
  useMemberNames,
  useMemberStatuses,
  useMemberTimeOff,
} from '../../lib/use-member-avatars.ts';
import { useMinute } from '../../lib/use-minute.ts';
import { useOfflineBoard } from '../../lib/use-offline-board.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useResolveTargets } from '../../lib/use-resolve-targets.ts';
import { useScrollEdges } from '../../lib/use-scroll-edges.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { useCommands, useOpenPalette } from '../command/command-provider.tsx';
import { CycleBar } from '../cycles/cycle-bar.tsx';
import { useCycles } from '../cycles/use-cycles.ts';
import { FavouriteToggle } from '../favourites/favourite-toggle.tsx';
import { HillChart } from '../hill/hill-chart.tsx';
import { TypeIcon } from '../issue-types/type-icon.tsx';
import { type IssueType, useIssueTypes } from '../issue-types/use-issue-types.ts';
import { usePeek } from '../issues/issue-peek.tsx';
import { milestoneName } from '../milestones/milestone-model.ts';
import { MilestonesLine } from '../milestones/milestones-line.tsx';
import { useMilestoneNames } from '../milestones/use-milestones.ts';
import { BoardDependencies } from '../projects/board-dependencies.tsx';
import { ProjectUpdates } from '../projects/project-updates.tsx';
import { composingTitle } from '../sandbox/carried-issue.ts';
import { TwoWindowsPrompt } from '../sandbox/two-windows-prompt.tsx';
import { noteTrashed } from '../trash/trashed-store.ts';
import { SuggestIssue } from '../triage/suggest-issue.tsx';
import { useTriageOpener } from '../triage/triage-link.tsx';
import { useLive, useLiveEvents } from '../workspace/live.tsx';
import { BoardAbout } from './board-about.tsx';
import {
  canMoveCards,
  cardClass,
  columnClass,
  columnsClass,
  countByStatus,
  keyColumns,
} from './board-classes.ts';
import { useBoardDrag } from './board-drag.ts';
import { BoardFilters } from './board-filters.tsx';
import { BoardToolbar } from './board-toolbar.tsx';
import {
  keepView,
  layoutFromParams,
  layoutParams,
  viewFromParams,
  viewName,
  withParams,
} from './board-view.ts';
import { BulkBar } from './bulk-bar.tsx';
import { CardContextMenu } from './card-context-menu.tsx';
import { cardEvents } from './card-events.ts';
import { CardFields } from './card-fields.tsx';
import { CardFooter } from './card-footer.tsx';
import { HeldCardMenu } from './card-menu.tsx';
import { flashChanged } from './card-motion.ts';
import { ColumnHeading, ColumnOptions } from './column-head.tsx';
import { ColumnJump } from './column-jump.tsx';
import { columnHeadClass } from './column-strip.ts';
import { DoneFoldFoot } from './done-fold-button.tsx';
import { FoldButton, FoldedStrip } from './folded-column.tsx';
import { columnTemplate, useFoldedColumns } from './folded-columns.ts';
import { offersGapAdd } from './gap-add.ts';
import { GapList } from './gap-list.tsx';
import { MoveUndo } from './move-undo-toast.tsx';
import { NewIssueForm } from './new-issue-form.tsx';
import { OtherView } from './other-view.tsx';
import { selectedAsLines } from './selected-keys.ts';
import { ShortcutHelp } from './shortcut-help.tsx';
import { subIssueProgress } from './sub-issue-progress.ts';
import { useAskedFor } from './use-asked-for.ts';
import { useAssignToMe } from './use-assign-me.ts';
import { useBlocked } from './use-blocked.ts';
import { useBoardFields } from './use-board-fields.ts';
import { useBoardKeyboard } from './use-board-keyboard.ts';
import { useBoardStates } from './use-board-states.ts';
import { useBoardUndo } from './use-board-undo.ts';
import { useBoardView } from './use-board-view.ts';
import { useCardFlip } from './use-card-flip.ts';
import { useDoneFold } from './use-done-fold.ts';
import { useSavedViews } from './use-saved-views.ts';
import { useSelection } from './use-selection.ts';
import { VIEW_PANEL_ID, ViewSwitch } from './view-switch.tsx';
import { useBoardWatch } from './watch-board.tsx';
import { useColumnLimits, WipLimitControl } from './wip-limit-control.tsx';

/**
 * A project's board: the middle of the workspace (see `WorkspaceFrame`),
 * with the chat docked below it and the boards listed on the left.
 */
export function ProjectBoard({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t, locale } = useT();
  const avatars = useMemberAvatars();
  const statuses = useMemberStatuses();
  const timeOff = useMemberTimeOff();
  const resolveTargets = useResolveTargets(workspaceId, projectId);
  // Marks near or past a target move on with the clock, only where there are targets.
  const minute = useMinute(Object.keys(resolveTargets).length > 0);
  const [title, setTitle] = useState('');
  // Picked from the priority hint, never guessed; kept with the title it was
  // picked for, so rewriting the title drops it rather than filing it stale.
  const [chosen, setChosen] = useState<{ priority: IssuePriority; forTitle: string } | null>(null);
  // The type new issues are added with; kept for the next, as several of a kind often come together.
  const [newType, setNewType] = useState<string | null>(null);
  const priority = chosen && chosen.forTitle === title ? chosen.priority : null;

  // Read from IndexedDB: it renders offline and survives a reload mid-edit.
  const board = useOfflineBoard(workspaceId, projectId);
  // Which cards still wait on an issue not yet done (Blocked by).
  const blocked = useBlocked(workspaceId, projectId);
  // How often each card was asked for again through triage.
  const askedFor = useAskedFor(workspaceId, projectId);

  // The filter lives in the URL (C1), so a filtered board is a link. Every
  // issue is already on the device, so narrowing it needs no request.
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filter = filterFromParams(params);
  const sort = sortFromParams(params);
  const go = (next: BoardFilter, nextSort: BoardSort) => {
    const query = new URLSearchParams(filterToQuery(next));
    if (nextSort !== 'manual') query.set('sort', nextSort);
    // The view (table, timeline) and its settings stay as they were.
    const text = keepView(query.toString(), params);
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };
  const setFilter = (next: BoardFilter) => go(next, sort);
  // A saved view brings its own layout: the view, order and grouping it was kept in.
  const pickView = (next: BoardFilter, layout: BoardLayout) => {
    const text = withParams(filterToQuery(next), layoutParams(layout));
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };
  // Sorted, a column's order is the sort's, so cards are not dragged into place.
  const manual = sort === 'manual';
  // Time, points or sizes: the estimate filter and order read the board's own.
  const scale = useEstimateScale();
  const shown = sortCards(
    board.issues.filter((issue) =>
      matchesFilter(
        { ...issue, blocked: blocked.blocked.has(issue.id), estimateScale: scale },
        filter,
      ),
    ),
    sort,
    blocked.holdingUp,
    scale,
  );
  // The usual columns, and any of the board's own statuses each beside its category's.
  const allColumns = boardColumns(useBoardStates(workspaceId, projectId).states);
  // The board's own fields: a column each in the table, the chosen two on its cards.
  const ownFields = useBoardFields(workspaceId, projectId).fields;
  const onCards = useMemo(() => cardFields(ownFields), [ownFields]);
  const memberNames = useMemberNames();
  const types = useIssueTypes(workspaceId).byId;
  const columns = allColumns.filter((column) => !filter.status || column.status === filter.status);
  const columnKeys = columns.map((column) => column.key);
  const keyOf = (issue: { status: IssueStatus; stateId?: string | null }) =>
    columnKeyOf(issue, allColumns);
  // Done issues finished over two weeks ago wait behind "Show older" (done-fold.ts):
  // on the board and in the table, which draw `onShow`; the counts stay all of `shown`.
  // The timeline, laid out by day, shows every one.
  const doneFold = useDoneFold(projectId, shown, viewFromParams(params) === 'timeline');
  const onShow = doneFold.visible;
  // The table and timeline show what the columns would: the same issues, in the same order.
  const cycles = useCycles(workspaceId, projectId).data?.cycles ?? [];
  const peek = usePeek();
  const views = useBoardView(
    projectId,
    onShow.filter((issue) => columnKeys.includes(keyOf(issue))),
    cycles,
    peek.peeked,
  );
  const onBoard = views.view === 'board';
  const fold = useFoldedColumns(projectId);
  const columnCounts = countByStatus(shown, keyOf);
  // Cards are carried among those drawn, so a place in a column is one on the screen.
  const drag = useBoardDrag(onShow, columns, board.updateIssue, allColumns);
  // One offer to undo, for a move or a new priority, whichever came last.
  const undo = useBoardUndo(drag, shown, board.updateIssue);
  // One note at the foot at a time: the Trash's replaces the move's.
  const trashed = (issues: readonly { id: string; key: string }[]) => {
    undo.dismiss();
    noteTrashed(workspaceId, issues);
  };
  // A card the server never had is gone for good; one it had waits in the Trash.
  const deleteCard = (issue: { id: string; key: string; pending: boolean }) =>
    board.deleteIssue(issue.id).then(() => {
      if (!issue.pending) trashed([issue]);
    });
  // Cards glide to where they now belong when the board redraws.
  const boardRoot = useRef<HTMLDivElement>(null);
  // The row of columns, which a phone scrolls sideways (column-jump.tsx).
  const strip = useRef<HTMLDivElement>(null);
  // On a phone, the column you were on is there again when you come back.
  useRememberedScroll(strip, `board:${projectId}`, !board.loading);
  // Measured again whenever the columns drawn change width, so a row with more to the right fades there.
  const stripEdges = useScrollEdges(
    strip,
    `${board.loading}|${columnKeys.join()}|${fold.folded.join()}`,
  );
  useCardFlip(boardRoot, drag.dragging !== null, views.view);
  const selection = useSelection();
  const touchFirst = useCoarsePointer();
  // Where focus goes once a bulk change is done and its picks are gone.
  const selectToggle = useRef<HTMLButtonElement>(null);
  // The new issue field, which the palette's New issue (C2) jumps to.
  const titleField = useRef<HTMLInputElement>(null);
  const labels = useQuery({
    queryKey: ['labels', workspaceId],
    queryFn: () => call(contracts['labels.list'], { params: { workspaceId } }),
  });
  const labelById = new Map((labels.data?.labels ?? []).map((label) => [label.id, label]));
  const milestoneNames = useMilestoneNames(workspaceId, projectId);

  const pullBoard = useCoalesced(board.refresh);
  // The frame's one connection (it reports this board as where we are, and
  // hears this project's issues); a burst of events is one pull.
  const { state: realtimeState } = useLive();
  const myId = useMyId();
  useLiveEvents((event) => {
    if (!concernsBoard(event, projectId)) return;
    pullBoard();
    // Someone else's change to a card on this board: it glows once when redrawn.
    if (
      (event.type === 'issue.created' || event.type === 'issue.updated') &&
      event.actorId !== myId
    ) {
      flashChanged(event.issueId);
    }
  });
  // Events missed while the connection was down are not replayed: read again on return.
  useEffect(() => {
    if (realtimeState === 'live') pullBoard();
  }, [realtimeState, pullBoard]);

  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });

  const role = workspace.data?.workspace.role;
  // The same checks the palette makes for its commands (C2).
  const canCreate = may(role, 'newIssue');
  const canEdit = may(role, 'editIssue');
  const canDelete = may(role, 'deleteIssue');

  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const thisProject = projects.data?.projects.find((p) => p.id === projectId);
  const projectName = thisProject?.name ?? t('board.thisBoard');
  usePageTitle(thisProject?.name);
  const wip = useColumnLimits(thisProject?.wipLimits, board.issues);
  // Each parent's sub-issues on this board, done of all, for its card.
  const progress = subIssueProgress(board.issues);
  // Cards with a comment started and not sent, on this device.
  const commentDrafts = useKeptDraftBoxes(board.issues.map((issue) => commentDraftBox(issue.id)));
  const canLimit = may(role, 'saveView');
  const compose = () => {
    titleField.current?.scrollIntoView({ block: 'nearest' });
    titleField.current?.focus();
  };
  const [helpOpen, setHelpOpen] = useState(false);
  // Opened from the board's actions, kept here so they open above the board.
  const [planningCycle, setPlanningCycle] = useState(false);
  const [updatesOpen, setUpdatesOpen] = useState(false);
  const [milestonesOpen, setMilestonesOpen] = useState(false);
  const [dependenciesOpen, setDependenciesOpen] = useState(false);
  const [hillOpen, setHillOpen] = useState(false);
  // Folded by its options, focus goes to the strip that opens it again.
  const foldColumn = (key: string) => {
    fold.toggle(key);
    requestAnimationFrame(() =>
      strip.current?.querySelector<HTMLElement>(`[data-folded="${key}"]`)?.focus(),
    );
  };
  const openTriage = useTriageOpener(workspaceId, projectId, thisProject);
  const watch = useBoardWatch(workspaceId, projectId);
  const saved = useSavedViews(workspaceId, projectId);
  useCommands(
    boardCommands({
      projectName,
      compose,
      selecting: selection.on,
      toggleSelecting: selection.toggleOn,
      filtered: isFiltered(filter),
      clearFilters: () => setFilter({}),
      showShortcuts: () => setHelpOpen(true),
      openTriage,
      me: myId,
      narrowToAssignee: (assignee) => setFilter(withField(filter, 'assigneeId', assignee)),
      narrowTo: (view) => setFilter({ ...filter, ...view }),
      watch: watch.command,
      planProject: () => router.push(planHref(workspaceId, projectId)),
      locale,
    }).concat(
      savedViewCommands(
        saved.views,
        (viewId) => {
          const view = saved.views.find((v) => v.id === viewId);
          if (view) pickView(view.filter, view.layout);
        },
        locale,
      ),
    ),
  );

  // The board's single keys (C2), each gated as its button is.
  const assignToMe = useAssignToMe(workspaceId, myId, board.refresh);
  const { keepFocusOn } = useBoardKeyboard({
    role,
    // J and K in the peek show the next issue there.
    peek,
    // A folded column's cards are out of the way of the keys too. In the
    // table and the timeline, J and K go down the issues as they are shown.
    columns: keyColumns(columnKeys, fold.folded, onShow, views.order, keyOf),
    cards: onShow,
    compose,
    setStatus: (id, status) => void board.updateIssue(id, { status }),
    setPriority: undo.setPriority,
    // Only a board has columns to carry a card between.
    lift: onBoard ? drag.lift : () => {},
    select: (id) => {
      if (!selection.on) selection.toggleOn();
      selection.toggle(id);
    },
    assignToMe,
    openPalette: useOpenPalette(),
    openHelp: () => setHelpOpen(true),
    selecting: selection.on,
    stopSelecting: () => {
      selection.toggleOn();
      selectToggle.current?.focus();
    },
  });

  // Arrived from the palette's New issue elsewhere: straight to the field,
  // then the address loses the flag so a reload does not do it again.
  const composing = params.get(COMPOSE_PARAM) !== null;
  useEffect(() => {
    if (!composing || !canCreate) return;
    // A title carried from the landing's duplicate finder starts the field off.
    const carried = composingTitle(new URLSearchParams(window.location.search));
    if (carried) setTitle(carried);
    titleField.current?.focus();
    const here = new URLSearchParams(window.location.search);
    const query = keepView(filterToQuery(filterFromParams(here)), here);
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [composing, canCreate, router, pathname]);

  if (workspace.isError)
    return <ErrorState message={(workspace.error as Error).message} locale={locale} />;

  const movable = canMoveCards(canEdit, manual);
  // Adding an issue in the gap between two cards (gap-list.tsx).
  const gapAdd = offersGapAdd({
    manual,
    canCreate,
    touchFirst,
    dragging: drag.dragging,
    lifted: drag.lifted,
  });
  const { openOnEnter, moveByKey, peekOnPlainClick } = cardEvents(peek, drag, keepFocusOn, keyOf);

  function onCreate(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    setTitle('');
    setChosen(null);
    void board.createIssue({
      title: trimmed,
      ...(priority ? { priority } : {}),
      ...(newType ? { typeId: newType } : {}),
    });
  }

  return (
    <div ref={boardRoot} className="relative px-4 py-4 sm:px-6 sm:py-5">
      {/* Said aloud as a card is lifted, moved and dropped by keyboard. */}
      <p className="sr-only" aria-live="assertive">
        {drag.said}
      </p>
      {/* The board's name and what it is for, then how it syncs and how it is shown. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 items-center gap-2.5">
          {/* Its colour from the id, so it holds still while the name loads. */}
          <TintMark id={projectId} name={thisProject?.name} />
          <h1 className="min-w-0 truncate text-lg font-medium tracking-tight text-content">
            {projectName}
          </h1>
          <FavouriteToggle workspaceId={workspaceId} kind="project" targetId={projectId} />
        </span>
        <BoardAbout
          workspaceId={workspaceId}
          projectId={projectId}
          description={thisProject?.description}
          canEdit={may(role, 'describeBoard')}
        />
        <span className="ml-auto flex shrink-0 items-center gap-3">
          <SyncStatus online={board.online} pending={board.pending} />
          <ViewSwitch view={views.view} onChange={views.setView} />
        </span>
      </div>

      {/* Only on a demo workspace: an invitation to watch a change arrive in a second window. */}
      <TwoWindowsPrompt projectId={projectId} demo={workspace.data?.workspace.demo} myId={myId} />

      <SuggestIssue
        workspaceId={workspaceId}
        projectId={projectId}
        role={role}
        triageOn={thisProject?.triageEnabled === true}
      />

      {/* One row of controls: add an issue, narrow and order the board, then
          its own actions. The filter panel hangs from this row. */}
      <div className="relative mt-3 flex flex-wrap items-start gap-2">
        <NewIssueForm
          workspaceId={workspaceId}
          role={role}
          title={title}
          onTitle={setTitle}
          onCreate={onCreate}
          titleField={titleField}
          priority={priority}
          onChoosePriority={(next) => setChosen(next ? { priority: next, forTitle: title } : null)}
          projectId={projectId}
          typeId={newType}
          onType={setNewType}
        />
        <BoardFilters
          workspaceId={workspaceId}
          projectId={projectId}
          filter={filter}
          onChange={setFilter}
          layout={layoutFromParams(params)}
          onPickView={pickView}
          canEdit={may(role, 'saveView')}
          labels={labels.data?.labels ?? []}
        >
          {/* The table sorts by its headers, and the timeline by day. */}
          <SortChoice sort={sort} onChange={(next) => go(filter, next)} hidden={!onBoard} />
        </BoardFilters>
        <BoardToolbar
          workspaceId={workspaceId}
          projectId={projectId}
          project={thisProject}
          role={role}
          boardName={projectName}
          selecting={selection.on}
          onToggleSelecting={selection.toggleOn}
          selectToggle={selectToggle}
          onShowShortcuts={() => setHelpOpen(true)}
          onPlanCycle={() => setPlanningCycle(true)}
          onOpenMilestones={() => setMilestonesOpen(true)}
          onWriteUpdate={() => setUpdatesOpen(true)}
          onOpenDependencies={() => setDependenciesOpen(true)}
          onOpenHill={() => setHillOpen(true)}
        />
      </div>
      <FilterSummary filter={filter} shown={shown.length} total={board.issues.length} />

      <CycleBar
        workspaceId={workspaceId}
        projectId={projectId}
        canPlan={canEdit}
        showingOnly={filter.cycleId}
        onShowOnly={(cycleId) => setFilter(withField(filter, 'cycleId', cycleId ?? ''))}
        planning={planningCycle}
        onPlanned={() => setPlanningCycle(false)}
      />

      <MilestonesLine
        workspaceId={workspaceId}
        projectId={projectId}
        canEdit={canEdit}
        canDelete={may(role, 'deleteMilestone')}
        open={milestonesOpen}
        onOpenChange={setMilestonesOpen}
        showingOnly={filter.milestoneId}
        onShowOnly={(milestoneId) => setFilter(withField(filter, 'milestoneId', milestoneId ?? ''))}
      />

      {/* The boards this one waits on and holds up, when there are any. */}
      <BoardDependencies
        workspaceId={workspaceId}
        projectId={projectId}
        canEdit={may(role, 'linkBoards')}
        open={dependenciesOpen}
        onOpenChange={setDependenciesOpen}
      />

      {/* The board's hill chart, when opened from Hill among its actions. */}
      <HillChart
        workspaceId={workspaceId}
        projectId={projectId}
        canEdit={canEdit}
        open={hillOpen}
        onOpenChange={setHillOpen}
      />

      {/* The latest word on how the board is going, when there is one. */}
      <ProjectUpdates
        workspaceId={workspaceId}
        projectId={projectId}
        canWrite={may(role, 'writeUpdate')}
        open={updatesOpen}
        onOpenChange={setUpdatesOpen}
      />
      {helpOpen && <ShortcutHelp role={role} onClose={() => setHelpOpen(false)} />}
      <HeldCardMenu
        issue={shown.find((issue) => issue.id === drag.held)}
        columns={BOARD_COLUMNS}
        onMove={drag.moveHeld}
        onPriority={undo.setPriority}
        onTake={assignToMe}
        me={myId}
        onOpen={peek.open}
        onClose={drag.letGoOfHeld}
      />
      <CardContextMenu
        workspaceId={workspaceId}
        strip={strip}
        cards={shown}
        columns={BOARD_COLUMNS}
        me={myId}
        onOpen={peek.open}
        onMove={drag.moveHeld}
        onPriority={undo.setPriority}
        onTake={assignToMe}
        canEdit={canEdit}
      />
      <MoveUndo move={undo.shown} onUndo={undo.undo} onDismiss={undo.dismiss} />
      {selection.on && (
        <BulkBar
          workspaceId={workspaceId}
          // Only cards on show that exist on the server: a filter can hide a
          // pick, and a card made offline has nothing to change yet.
          issueIds={onShow.filter((i) => !i.pending && selection.has(i.id)).map((i) => i.id)}
          online={board.online}
          canDelete={canDelete}
          labels={labels.data?.labels ?? []}
          boardTypeIds={thisProject?.typeIds ?? []}
          copyText={selectedAsLines(onShow.filter((i) => selection.has(i.id)))}
          onTrashed={(ids) => trashed(onShow.filter((issue) => ids.includes(issue.id)))}
          onDone={() => {
            selection.clear();
            selectToggle.current?.focus();
            void board.refresh();
          }}
        />
      )}

      {!board.loading && board.issues.length === 0 ? (
        <div className="mt-6">
          <EmptyView view="issues" workspaceId={workspaceId} canFill={canCreate} />
        </div>
      ) : null}

      <div id={VIEW_PANEL_ID} role="tabpanel" aria-label={viewName(views.view, locale)}>
        {onBoard ? (
          <>
            {/* Columns never narrower than a card's title needs, the board scrolling
              sideways instead; on a phone, a column at a time (columnsClass). */}
            <ColumnJump columns={columns} counts={columnCounts} strip={strip} />
            <div
              ref={strip}
              onScroll={stripEdges.measure}
              className={`${columnsClass(drag.dragging !== null)} md:[grid-template-columns:var(--columns)] md:[mask-image:var(--edge-fade)]`}
              style={
                {
                  '--columns': columnTemplate(columnKeys, fold.folded),
                  '--edge-fade': edgeFade(stripEdges),
                } as CSSProperties
              }
            >
              {columns.map((column) => {
                const columnIssues = shown.filter((issue) => keyOf(issue) === column.key);
                const columnCards = onShow.filter((issue) => keyOf(issue) === column.key);
                const folded = fold.folded.includes(column.key);
                const head = headOf(column, wip, columnIssues.length, { canLimit, gapAdd });

                return (
                  <section
                    key={column.key}
                    {...drag.columnProps(column.key)}
                    className={`${columnClass(drag.isOver(column.key))} ${folded ? 'md:px-1' : ''}`}
                  >
                    {folded ? (
                      <FoldedStrip
                        column={column}
                        count={columnIssues.length}
                        onShow={() => fold.toggle(column.key)}
                      />
                    ) : null}
                    {/* Folded, from a wide screen up only its strip shows; on a phone it is as ever. */}
                    <div className={folded ? 'contents md:hidden' : 'contents'}>
                      <div
                        data-column-head
                        className={columnHeadClass({
                          columns: columns.length,
                          limited: head.limit !== undefined,
                        })}
                      >
                        <ColumnHeading
                          status={column.status}
                          own={head.own}
                          count={head.count}
                          limit={head.limit}
                        />
                        <ColumnOptions status={column.status} ownName={column.name}>
                          {head.limitable ? (
                            <WipLimitControl
                              workspaceId={workspaceId}
                              projectId={projectId}
                              status={column.status}
                              limits={wip.limits}
                            />
                          ) : null}
                          <FoldButton column={column} onFold={() => foldColumn(column.key)} />
                        </ColumnOptions>
                      </div>

                      <GapList
                        status={column.status}
                        cards={columnCards}
                        offered={head.gapAdd}
                        onAdd={board.createIssue}
                        end={
                          <>
                            <DropSlot shown={drag.slotAt(column.key, columnCards.length)} />
                            {head.builtIn ? (
                              <DoneFoldFoot status={column.status} fold={doneFold} />
                            ) : null}
                          </>
                        }
                        items={columnCards.map((issue, index) => (
                          <Fragment key={issue.id}>
                            <DropSlot shown={drag.slotAt(column.key, index)} />
                            <li
                              {...drag.cardProps(issue.id, index, movable, touchFirst)}
                              // Focused whole by the J, K, H and L keys (C2); Enter on it opens it.
                              data-card={issue.id}
                              data-status={issue.status}
                              tabIndex={-1}
                              aria-label={`${issue.key} ${issue.title}`}
                              onKeyDown={(event) => openOnEnter(event, issue)}
                              className={cardClass(issue.pending, drag.cardState(issue.id))}
                            >
                              <CardHeader
                                issue={issue}
                                type={issue.typeId ? types.get(issue.typeId) : undefined}
                                canEdit={movable}
                                canDelete={canDelete}
                                lifted={drag.lifted?.id === issue.id}
                                onMoveKey={(event) => moveByKey(event, issue)}
                                onMoveBlur={() => drag.putBack(issue)}
                                onDelete={() => deleteCard(issue)}
                                selecting={selection.on}
                                selected={selection.has(issue.id)}
                                onSelect={() => selection.toggle(issue.id)}
                              />

                              {/* Offline-created issues have no server row yet, so
                            there is nothing to open until they sync. */}
                              {issue.pending ? (
                                <p className="mt-1 break-words text-[13px] leading-[18px] text-content">
                                  {issue.title}
                                </p>
                              ) : (
                                <Link
                                  href={`/workspaces/${workspaceId}/issues/${issue.id}`}
                                  // A plain click peeks; Cmd, Ctrl or a middle click
                                  // still opens the issue's own page, as a link does.
                                  onClick={(event) => peekOnPlainClick(event, issue.id)}
                                  aria-current={peek.peeked === issue.id || undefined}
                                  // What flies to the heading as the card opens (issue-morph.ts).
                                  data-morph-title
                                  className="mt-1 block break-words text-pretty text-[13px] font-medium leading-[18px] text-content decoration-muted/50 underline-offset-2 hover:underline"
                                >
                                  {issue.title}
                                </Link>
                              )}

                              <CardFields
                                fields={fieldsForType(onCards, issue.typeId)}
                                values={issue.fields}
                                names={memberNames}
                              />

                              <CardFooter
                                issue={issue}
                                labels={labelById}
                                milestone={milestoneName(milestoneNames, issue.milestoneId)}
                                avatars={avatars}
                                statuses={statuses}
                                timeOff={timeOff}
                                blocked={blocked.blocked.has(issue.id)}
                                waitingOn={blocked.waitingOn.get(issue.id)}
                                holdingUp={blocked.holdingUp.get(issue.id)}
                                askedFor={askedFor.get(issue.id) ?? 0}
                                progress={progress.get(issue.id)}
                                drafted={commentDrafts.has(commentDraftBox(issue.id))}
                                targets={resolveTargets}
                                now={minute}
                              />
                            </li>
                          </Fragment>
                        ))}
                      />
                    </div>
                  </section>
                );
              })}
            </div>
          </>
        ) : (
          <OtherView
            workspaceId={workspaceId}
            projectId={projectId}
            views={views}
            ready={!board.loading && board.issues.length > 0}
            cycles={cycles}
            avatars={avatars}
            peeked={peek.peeked}
            onOpen={peek.open}
            onTitleClick={peekOnPlainClick}
            onRowKey={openOnEnter}
            selecting={selection.on}
            isSelected={selection.has}
            onSelect={selection.toggle}
            doneFold={doneFold}
            fields={ownFields}
            names={memberNames}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Card controls that wait for the pointer or for focus, on a screen with a
 * pointer; on a touch screen there is no hover, so they always show.
 */
const QUIET =
  'transition-opacity duration-[var(--micro)] [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100';

/**
 * A card's top line: its pick box while selecting, its key and Move on the
 * left; its priority (or Unsynced) and Delete on the right.
 */
function CardHeader({
  issue,
  type,
  canEdit,
  canDelete,
  lifted,
  onMoveKey,
  onMoveBlur,
  onDelete,
  selecting,
  selected,
  onSelect,
}: {
  issue: { key: string; title: string; pending: boolean; priority: IssuePriority };
  /** Its type, shown by its icon before the key. */
  type: IssueType | undefined;
  canEdit: boolean;
  canDelete: boolean;
  lifted: boolean;
  onMoveKey: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onMoveBlur: () => void;
  onDelete: () => void;
  selecting: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useT();
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2">
        {selecting && !issue.pending && (
          <input
            type="checkbox"
            checked={selected}
            onChange={onSelect}
            aria-label={t('board.selectCard', { key: issue.key })}
            className="accent-accent"
          />
        )}
        {type ? <TypeIcon type={type} size={12} label={type.name} /> : null}
        <span className="whitespace-nowrap font-mono text-[10.5px] tracking-tight text-faint">
          {issue.key}
        </span>
        {canEdit && (
          <span className={lifted ? '' : QUIET}>
            <MoveButton
              label={issue.key}
              lifted={lifted}
              onKeyDown={onMoveKey}
              onBlur={onMoveBlur}
            />
          </span>
        )}
      </span>
      <span className="flex items-center gap-1">
        {issue.pending ? (
          <span
            title={t('board.unsyncedTitle')}
            className="text-[11px] font-medium text-amber-500/90"
          >
            {t('board.unsynced')}
          </span>
        ) : (
          <PriorityBadge priority={issue.priority} />
        )}
        {/* Deleting goes through the same offline queue as every other
            board write, so it works with no connection. */}
        <span className={QUIET}>
          <DeleteButton
            allowed={canDelete}
            kind="issue"
            name={issue.pending ? issue.title : `${issue.key} · ${issue.title}`}
            // One not yet sent never reached the server, so it has no Trash to wait in.
            outcome={issue.pending ? undefined : t('issue.deleteOutcome')}
            onConfirm={onDelete}
            className="-my-1 -mr-1"
          />
        </span>
      </span>
    </div>
  );
}

/** The keyboard way to move a card; pointers drag the card itself. */
function MoveButton({
  label,
  lifted,
  onKeyDown,
  onBlur,
}: {
  label: string;
  lifted: boolean;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  /** Leaving the button puts a lifted card back. */
  onBlur: () => void;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      data-move
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      aria-label={t('board.moveLabel', { key: label })}
      aria-pressed={lifted}
      // A larger, unseen place to press, so a finger finds it (2.5.8).
      className="relative cursor-grab rounded px-1 text-[10px] text-faint after:absolute after:-inset-2 after:content-[''] transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
    >
      {t('board.move')}
    </button>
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
 * Under the filter bar, what the filter leaves showing. Always mounted, so
 * a change of count is announced, not just shown; with no filter it is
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
  // At the end of the filter bar; the note, when sorted, on a line below.
  // On a phone the list is held narrower than its longest choice, so it
  // shares a line with Mine and Filter instead of taking one of its own.
  return (
    <>
      <label className="flex items-center gap-2 text-sm text-muted sm:text-xs">
        <span>{t('board.order')}</span>
        <select
          value={sort}
          onChange={(event) => onChange(event.target.value as BoardSort)}
          className="h-11 max-w-40 rounded-full border border-line bg-raised px-3.5 text-sm text-content shadow-card focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:h-8 sm:max-w-none sm:px-3 sm:text-xs"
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

/** Where a dragged card will land: a slot that opens between the cards. */
function DropSlot({ shown }: { shown: boolean }) {
  return shown ? <li aria-hidden="true" className="drop-slot" /> : null;
}

/**
 * What a column's head shows. A category's own column keeps its limit and
 * the gap to add in; one of the board's own statuses has neither.
 */
function headOf(
  column: BoardColumn,
  wip: ReturnType<typeof useColumnLimits>,
  total: number,
  allowed: { canLimit: boolean; gapAdd: boolean },
) {
  const builtIn = column.stateId === null;
  return {
    builtIn,
    limitable: allowed.canLimit && builtIn,
    gapAdd: allowed.gapAdd && builtIn,
    own: column.name && column.colour ? { name: column.name, colour: column.colour } : null,
    count: builtIn ? wip.count(column.status, total) : total,
    limit: builtIn ? wip.of(column.status) : undefined,
  };
}
