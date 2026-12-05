'use client';

import {
  type Avatar as AvatarRef,
  BOARD_COLUMNS,
  type BoardFilter,
  contracts,
  type IssuePriority,
} from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, Fragment, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { DeleteButton } from '../../components/delete-button.tsx';
import { EmptyView } from '../../components/empty-view.tsx';
import { SyncStatus } from '../../components/sync-status.tsx';
import { Avatar } from '../../components/ui/avatar.tsx';
import { LabelDot, PriorityBadge, StatusHeading } from '../../components/ui/badges.tsx';
import { DueChip } from '../../components/ui/due-chip.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { ErrorState } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import {
  filterFromParams,
  filterToQuery,
  isFiltered,
  matchesFilter,
  withField,
} from '../../lib/board-filter.ts';
import {
  BOARD_SORTS,
  type BoardSort,
  SORT_NAMES,
  sortCards,
  sortFromParams,
} from '../../lib/board-sort.ts';
import { type EstimateLine, estimateLine } from '../../lib/estimate.ts';
import { COMPOSE_PARAM } from '../../lib/links.ts';
import { boardCommands } from '../../lib/page-commands.ts';
import { may } from '../../lib/permissions.ts';
import { useCoalesced } from '../../lib/realtime.ts';
import { concernsBoard } from '../../lib/realtime-events.ts';
import { useCoarsePointer } from '../../lib/use-coarse-pointer.ts';
import { useMemberAvatars } from '../../lib/use-member-avatars.ts';
import { useOfflineBoard } from '../../lib/use-offline-board.ts';
import { useMyId } from '../../lib/use-people.ts';
import { useCommands, useOpenPalette } from '../command/command-provider.tsx';
import { CycleBar } from '../cycles/cycle-bar.tsx';
import { carriedChip } from '../cycles/cycle-days.ts';
import { DuplicateHints } from '../issues/duplicate-hints.tsx';
import { usePeek } from '../issues/issue-peek.tsx';
import { PriorityHint } from '../issues/priority-hint.tsx';
import { ProjectUpdates } from '../projects/project-updates.tsx';
import { TemplatesPanel } from '../templates/templates-panel.tsx';
import { SuggestIssue } from '../triage/suggest-issue.tsx';
import { TriageLink, useTriageOpener } from '../triage/triage-link.tsx';
import { useLive, useLiveEvents } from '../workspace/live.tsx';
import { useBoardDrag } from './board-drag.ts';
import { BoardFilters } from './board-filters.tsx';
import { BulkBar } from './bulk-bar.tsx';
import { cardEvents } from './card-events.ts';
import { flashChanged } from './card-motion.ts';
import { DeleteBoard } from './delete-board.tsx';
import { ExportTime } from './export-time.tsx';
import { RepeatsPanel } from './repeats-panel.tsx';
import { SaveBoardTemplate } from './save-board-template.tsx';
import { ShortcutHelp } from './shortcut-help.tsx';
import { useAskedFor } from './use-asked-for.ts';
import { useBlocked } from './use-blocked.ts';
import { useBoardKeyboard } from './use-board-keyboard.ts';
import { useCardFlip } from './use-card-flip.ts';
import { useSelection } from './use-selection.ts';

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
  const avatars = useMemberAvatars();
  const [title, setTitle] = useState('');
  // Picked from the priority hint, or not at all; never guessed silently.
  // Kept with the title it was picked for: a suggestion is about that text,
  // so rewriting the title drops it rather than filing a stale priority.
  const [chosen, setChosen] = useState<{ priority: IssuePriority; forTitle: string } | null>(null);
  const priority = chosen && chosen.forTitle === title ? chosen.priority : null;

  // The board reads from IndexedDB rather than the network, so it renders with
  // no connection and survives a reload mid-edit.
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
    const text = query.toString();
    router.replace(text ? `${pathname}?${text}` : pathname, { scroll: false });
  };
  const setFilter = (next: BoardFilter) => go(next, sort);
  // Sorted, a column's order is the sort's, so cards are not dragged into place.
  const manual = sort === 'manual';
  const shown = sortCards(
    board.issues.filter((issue) => matchesFilter(issue, filter)),
    sort,
  );
  const columns = BOARD_COLUMNS.filter((column) => !filter.status || column === filter.status);
  const drag = useBoardDrag(shown, columns, board.updateIssue);
  // Cards glide to where they now belong when the board redraws.
  const boardRoot = useRef<HTMLDivElement>(null);
  useCardFlip(boardRoot, drag.dragging !== null);
  const selection = useSelection();
  const peek = usePeek();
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

  // Reporting the project as our location is what lets other people see who
  // else is looking at this board. An issue event for this project pulls
  // through to a reconcile, so someone else's change lands immediately
  // instead of waiting for the next scheduled sync; anything else (a chat
  // message, another project's issue) does not touch the board, and a burst
  // is one pull.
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
  // Events sent while the connection was down are not replayed, so the board
  // is read again whenever it comes back.
  useEffect(() => {
    if (realtimeState === 'live') pullBoard();
  }, [realtimeState, pullBoard]);

  const workspace = useQuery({
    queryKey: ['workspace', workspaceId],
    queryFn: () => call(contracts['workspaces.get'], { params: { workspaceId } }),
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
  const projectName = thisProject?.name ?? 'this board';
  const compose = () => {
    titleField.current?.scrollIntoView({ block: 'nearest' });
    titleField.current?.focus();
  };
  const [helpOpen, setHelpOpen] = useState(false);
  const openTriage = useTriageOpener(workspaceId, projectId, thisProject);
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
    }),
  );

  // The board's single keys (C2), each gated as its button is.
  const { keepFocusOn } = useBoardKeyboard({
    role,
    columns: columns.map((column) => shown.filter((i) => i.status === column).map((i) => i.id)),
    cards: shown,
    compose,
    setStatus: (id, status) => void board.updateIssue(id, { status }),
    lift: drag.lift,
    select: (id) => {
      if (!selection.on) selection.toggleOn();
      selection.toggle(id);
    },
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
    titleField.current?.focus();
    const query = filterToQuery(filterFromParams(new URLSearchParams(window.location.search)));
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [composing, canCreate, router, pathname]);

  if (workspace.isError) return <ErrorState message={(workspace.error as Error).message} />;

  const movable = canMoveCards(canEdit, manual);
  const { openOnEnter, moveByKey, peekOnPlainClick } = cardEvents(peek, drag, keepFocusOn);

  function onCreate(event: FormEvent) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    setTitle('');
    setChosen(null);
    void board.createIssue({ title: trimmed, ...(priority ? { priority } : {}) });
  }

  return (
    <div ref={boardRoot} className="relative px-6 py-6">
      {/* Said aloud as a card is lifted, moved and dropped by keyboard. */}
      <p className="sr-only" aria-live="assertive">
        {drag.said}
      </p>
      <div className="flex items-center justify-between gap-4">
        <span className="flex min-w-0 items-center gap-1">
          <h1 className="truncate text-lg font-semibold tracking-tight text-content">
            {projectName}
          </h1>
          <DeleteBoard
            workspaceId={workspaceId}
            projectId={projectId}
            name={projectName}
            role={role}
          />
        </span>
        <SyncStatus online={board.online} pending={board.pending} />
      </div>

      <SuggestIssue
        workspaceId={workspaceId}
        projectId={projectId}
        role={role}
        triageOn={thisProject?.triageEnabled === true}
      />

      {canCreate && (
        <div className="mt-6">
          <form onSubmit={onCreate} className="flex gap-2">
            <input
              ref={titleField}
              aria-label="New issue title"
              // Escape leaves the field (keeping what was typed), back to the board's keys (C2).
              onKeyDown={(event) => {
                if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                  event.currentTarget.blur();
                }
              }}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="What needs doing?"
              className="flex-1 rounded-md border border-line bg-raised px-3 py-2 text-sm outline-none transition focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
            >
              Add issue
            </button>
          </form>

          {/* Below the form, never inside it: a hint must not be reachable
              by Tab between the field and the submit button, and must not
              move the button as it appears and disappears. */}
          <PriorityHint
            workspaceId={workspaceId}
            title={title}
            chosen={priority}
            onChoose={(next) => setChosen(next ? { priority: next, forTitle: title } : null)}
          />
          <DuplicateHints workspaceId={workspaceId} title={title} />
        </div>
      )}

      <BoardFilters
        workspaceId={workspaceId}
        projectId={projectId}
        filter={filter}
        onChange={setFilter}
        canEdit={may(role, 'saveView')}
        labels={labels.data?.labels ?? []}
      />
      <SortChoice sort={sort} onChange={(next) => go(filter, next)} />

      <CycleBar
        workspaceId={workspaceId}
        projectId={projectId}
        canPlan={canEdit}
        showingOnly={filter.cycleId}
        onShowOnly={(cycleId) => setFilter(withField(filter, 'cycleId', cycleId ?? ''))}
      />

      <div className="mt-3 flex items-center justify-between gap-4">
        {/* Always mounted, so a change of count is announced, not just shown. */}
        <p className="min-h-4 text-xs text-faint" aria-live="polite">
          {filterSummary(filter, shown.length, board.issues.length)}
        </p>
        <span className="flex items-center gap-3">
          <TriageLink
            workspaceId={workspaceId}
            projectId={projectId}
            project={thisProject}
            canSwitch={canEdit}
            canRead={canCreate}
          />
          {canCreate && (
            <Link
              href={`/workspaces/${workspaceId}/projects/${projectId}/import`}
              className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
            >
              Import
            </Link>
          )}
          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            // Keys a touch screen does not have: not offered there.
            className="flex items-center gap-1.5 rounded [@media(pointer:coarse)]:hidden px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
          >
            Shortcuts <Kbd>?</Kbd>
          </button>
          {canEdit && (
            <button
              type="button"
              ref={selectToggle}
              aria-pressed={selection.on}
              onClick={selection.toggleOn}
              className="rounded px-1.5 py-0.5 text-xs text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
            >
              {selection.on ? 'Done selecting' : 'Select issues'}
            </button>
          )}
        </span>
      </div>
      <ProjectUpdates
        workspaceId={workspaceId}
        projectId={projectId}
        canWrite={canEdit}
        aside={
          <>
            <TemplatesPanel workspaceId={workspaceId} projectId={projectId} role={role} />
            <RepeatsPanel workspaceId={workspaceId} projectId={projectId} allowed={canCreate} />
            <ExportTime workspaceId={workspaceId} projectId={projectId} boardName={projectName} />
            <SaveBoardTemplate
              workspaceId={workspaceId}
              projectId={projectId}
              boardName={projectName}
              allowed={may(role, 'newBoard')}
            />
          </>
        }
      />
      {helpOpen && <ShortcutHelp role={role} onClose={() => setHelpOpen(false)} />}

      {selection.on && (
        <BulkBar
          workspaceId={workspaceId}
          // Only cards on show that exist on the server: a filter can hide a
          // pick, and a card made offline has nothing to change yet.
          issueIds={shown.filter((i) => !i.pending && selection.has(i.id)).map((i) => i.id)}
          online={board.online}
          canDelete={canDelete}
          labels={labels.data?.labels ?? []}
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

      {/* Columns never narrower than a card's title needs: between the left
          rail and the right one the board scrolls sideways instead. On a
          phone they sit side by side too, each nearly the screen's width
          with the next peeking in, and snap into place as they are swiped. */}
      <div className={columnsClass(drag.dragging !== null)}>
        {columns.map((column) => {
          const columnIssues = shown.filter((issue) => issue.status === column);

          return (
            <section
              key={column}
              {...drag.columnProps(column)}
              className={columnClass(drag.isOver(column))}
            >
              <StatusHeading status={column} count={columnIssues.length} />

              <ul className="mt-3 min-h-12 flex-1 space-y-2">
                {columnIssues.map((issue, index) => (
                  <Fragment key={issue.id}>
                    <DropSlot shown={drag.slotAt(column, index)} />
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
                        canEdit={movable}
                        canDelete={canDelete}
                        lifted={drag.lifted?.id === issue.id}
                        onMoveKey={(event) => moveByKey(event, issue)}
                        onMoveBlur={() => drag.putBack(issue)}
                        onDelete={() => board.deleteIssue(issue.id)}
                        selecting={selection.on}
                        selected={selection.has(issue.id)}
                        onSelect={() => selection.toggle(issue.id)}
                      />

                      {/* Offline-created issues have no server row yet, so
                        there is nothing to open until they sync. */}
                      {issue.pending ? (
                        <p className="mt-1 text-sm text-content">{issue.title}</p>
                      ) : (
                        <Link
                          href={`/workspaces/${workspaceId}/issues/${issue.id}`}
                          // A plain click peeks; Cmd, Ctrl or a middle click
                          // still opens the issue's own page, as a link does.
                          onClick={(event) => peekOnPlainClick(event, issue.id)}
                          aria-current={peek.peeked === issue.id || undefined}
                          className="mt-1 block text-sm text-content hover:text-content hover:underline"
                        >
                          {issue.title}
                        </Link>
                      )}

                      <CardFooter
                        issue={issue}
                        labels={labelById}
                        avatars={avatars}
                        blocked={blocked.has(issue.id)}
                        askedFor={askedFor.get(issue.id) ?? 0}
                      />
                    </li>
                  </Fragment>
                ))}
                <DropSlot shown={drag.slotAt(column, columnIssues.length)} />
              </ul>
            </section>
          );
        })}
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
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2">
        {selecting && !issue.pending && (
          <input
            type="checkbox"
            checked={selected}
            onChange={onSelect}
            aria-label={`Select ${issue.key}`}
            className="accent-accent"
          />
        )}
        <span className="whitespace-nowrap font-mono text-[10px] text-faint">{issue.key}</span>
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
            title="Saved on this device, not yet synced"
            className="text-[10px] uppercase tracking-wide text-amber-500/90"
          >
            Unsynced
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
  return (
    <button
      type="button"
      data-move
      onKeyDown={onKeyDown}
      onBlur={onBlur}
      aria-label={`Move ${label}: Space to lift, arrow keys to move, Space to drop`}
      aria-pressed={lifted}
      className="cursor-grab rounded px-1 text-[10px] text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
    >
      Move
    </button>
  );
}

/**
 * A card's last line, the same height on every card: a dot for each label
 * and the due date on the left, the assignee's face on the right. The names
 * are in the dots' and the face's titles and read aloud, and written out in
 * full in the issue itself.
 */
function CardFooter({
  issue,
  labels,
  avatars,
  blocked,
  askedFor,
}: {
  issue: {
    labelIds?: readonly string[];
    dueOn?: string | null;
    estimateMinutes?: number | null;
    loggedMinutes?: number;
    status: string;
    assigneeName?: string | null;
    assigneeId?: string | null;
    carriedOver?: number;
  };
  labels: ReadonlyMap<string, { name: string; colour: string }>;
  avatars: ReadonlyMap<string, AvatarRef>;
  /** Still waiting on an issue not yet done. */
  blocked: boolean;
  /** Issues from triage marked a copy of this one. */
  askedFor: number;
}) {
  const shown = (issue.labelIds ?? []).flatMap((id) => {
    const label = labels.get(id);
    return label ? [{ id, ...label }] : [];
  });
  const finished = issue.status === 'DONE' || issue.status === 'CANCELED';
  const carried = carriedChip(issue.carriedOver ?? 0, finished);
  const time = estimateLine(issue.estimateMinutes, issue.loggedMinutes);
  const quiet = !issue.dueOn && !carried && !time && askedFor === 0 && !blocked;
  if (shown.length === 0 && !issue.assigneeName && quiet) return null;

  return (
    <div className="mt-2 flex min-h-6 items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2">
        {shown.length > 0 ? (
          <span className="flex items-center gap-1">
            {shown.map((label) => (
              <LabelDot key={label.id} name={label.name} colour={label.colour} />
            ))}
          </span>
        ) : null}
        <CardChips
          dueOn={issue.dueOn ?? null}
          time={time}
          finished={finished}
          carriedOver={issue.carriedOver ?? 0}
          blocked={blocked}
          askedFor={askedFor}
        />
      </span>
      {issue.assigneeName ? (
        <span title={issue.assigneeName} className="shrink-0">
          <Avatar
            name={issue.assigneeName}
            seed={issue.assigneeId ?? undefined}
            avatar={issue.assigneeId ? (avatars.get(issue.assigneeId) ?? null) : null}
            size="sm"
          />
          <span className="sr-only">Assigned to {issue.assigneeName}</span>
        </span>
      ) : null}
    </div>
  );
}

/** Logged against estimated, amber once past the estimate. */
function TimeChip({ time }: { time: EstimateLine }) {
  return (
    <span
      title={time.title}
      className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium tabular-nums ${
        time.over ? 'bg-amber-400/10 text-amber-200' : 'text-faint'
      }`}
    >
      <span aria-hidden="true">{time.text}</span>
      <span className="sr-only">{time.title}</span>
    </span>
  );
}

/** The small words on a card: when it is due, how long it has been carried, how often it was asked for, and whether it waits. */
function CardChips({
  dueOn,
  time,
  finished,
  carriedOver,
  blocked,
  askedFor,
}: {
  dueOn: string | null;
  /** Logged against estimated, when either is set. */
  time: EstimateLine | null;
  finished: boolean;
  carriedOver: number;
  blocked: boolean;
  askedFor: number;
}) {
  const carried = carriedChip(carriedOver, finished);
  return (
    <>
      {dueOn ? <DueChip dueOn={dueOn} finished={finished} /> : null}
      {time ? <TimeChip time={time} /> : null}
      {carried ? (
        <span
          title={`Carried on unfinished from ${carriedOver} earlier ${carriedOver === 1 ? 'cycle' : 'cycles'}`}
          className="rounded-full border border-amber-400/40 bg-amber-400/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
        >
          {carried}
        </span>
      ) : null}
      {askedFor > 0 ? (
        <span
          title={`Asked for ${askedFor} more ${askedFor === 1 ? 'time' : 'times'}: ${askedFor === 1 ? 'an issue' : 'issues'} from triage marked a copy of this one`}
          className="rounded-full border border-sky-400/40 bg-sky-400/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-200"
        >
          <span aria-hidden="true">+{askedFor} asked</span>
          <span className="sr-only">
            Asked for {askedFor} more {askedFor === 1 ? 'time' : 'times'}
          </span>
        </span>
      ) : null}
      {blocked && !finished ? (
        <span className="rounded-full border border-rose-400/40 bg-rose-400/10 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
          Blocked
        </span>
      ) : null}
    </>
  );
}

/** What a filter leaves showing, said once; nothing when there is no filter. */
function filterSummary(filter: BoardFilter, shown: number, total: number): string {
  if (!isFiltered(filter)) return '';
  if (shown === 0) return 'No issues match these filters.';
  return `Showing ${shown} of ${total} issues.`;
}

/** How the columns are ordered, and, when sorted, why cards cannot be dragged. */
function SortChoice({ sort, onChange }: { sort: BoardSort; onChange: (next: BoardSort) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
      <label className="flex items-center gap-2">
        <span>Order</span>
        <select
          value={sort}
          onChange={(event) => onChange(event.target.value as BoardSort)}
          className="rounded-md border border-line bg-surface px-2 py-1 text-xs text-content focus:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {BOARD_SORTS.map((option) => (
            <option key={option} value={option}>
              {SORT_NAMES[option]}
            </option>
          ))}
        </select>
      </label>
      {sort === 'manual' ? null : (
        <span className="text-faint">
          Sorted by {SORT_NAMES[sort].toLowerCase()}. Order by hand to drag cards into place.
        </span>
      )}
    </div>
  );
}

/** Where a dragged card will land: a slot that opens between the cards. */
function DropSlot({ shown }: { shown: boolean }) {
  return shown ? <li aria-hidden="true" className="drop-slot" /> : null;
}

/**
 * The row of columns. On a phone it scrolls sideways within itself, from
 * the page's edge, a column at a time; while a card is carried it does not
 * snap, so the board can scroll smoothly under the finger near an edge.
 */
function columnsClass(carrying: boolean): string {
  return [
    'mt-6 grid grid-flow-col auto-cols-[85%] gap-3 overflow-x-auto overscroll-x-contain -mx-6 px-6 scroll-px-6 pb-2',
    carrying ? '' : 'snap-x snap-mandatory',
    'md:mx-0 md:auto-cols-[minmax(11.5rem,1fr)] md:gap-4 md:overflow-visible md:px-0 md:pb-0 md:snap-none',
  ].join(' ');
}

/** A column, lit while a dragged card is over it. */
function columnClass(lit: boolean): string {
  return [
    'snap-start flex flex-col rounded-lg border p-3 transition-colors duration-[var(--micro)] ease-[var(--ease)]',
    lit ? 'border-accent/50 bg-accent/10' : 'border-line bg-raised/50',
  ].join(' ');
}

/** A card: amber edged while it waits to sync, and as the drag has it. */
function cardClass(pending: boolean | undefined, dragState: string): string {
  return [
    'board-card group rounded-md border bg-raised p-3 outline-none transition-[opacity,box-shadow,transform] duration-[var(--micro)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-accent-soft',
    pending ? 'border-amber-500/40' : 'border-line',
    dragState,
  ].join(' ');
}

/** Whether cards may be moved: by people who can edit, on a board ordered by hand. */
function canMoveCards(canEdit: boolean, manual: boolean): boolean {
  return canEdit && manual;
}
