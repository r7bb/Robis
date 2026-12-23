import {
  BOARD_COLUMNS,
  type BoardFilter,
  ISSUE_LABELS_MAX,
  type IssueStatus,
  NO_ASSIGNEE,
} from '@robis/shared';
import type { Command } from './commands.ts';

/**
 * The commands a page adds to the palette (C2) while it is on screen. Each
 * names the action its button needs, so the palette hides it exactly when
 * the page hides the button.
 */

/** The open issue: move it to any other status. */
export function issueCommands({
  issueKey,
  status,
  statusLabel,
  setStatus,
  askSapha,
  copyLink,
  duplicate,
}: {
  issueKey: string;
  status: IssueStatus;
  statusLabel: (status: IssueStatus) => string;
  setStatus: (status: IssueStatus) => void;
  /** Opens Sapha's panel about this issue; left out where Sapha cannot answer. */
  askSapha?: () => void;
  /** Copies the link to this issue's page. */
  copyLink?: () => void;
  /** Files a copy of this issue as new work. */
  duplicate?: () => void;
}): Command[] {
  const asking: Command[] = askSapha
    ? [
        {
          // No action: asking changes nothing, so anyone who can read the issue may.
          id: 'issue-ask-sapha',
          title: `Ask Sapha about ${issueKey}`,
          group: 'Actions',
          keywords: ['assistant', issueKey],
          run: askSapha,
        },
      ]
    : [];
  const copying: Command[] = copyLink
    ? [
        {
          // No action: a link shows only what its reader may already read.
          id: 'issue-copy-link',
          title: `Copy link to ${issueKey}`,
          group: 'Actions',
          keywords: ['share', 'url', 'address', issueKey],
          run: copyLink,
        },
      ]
    : [];
  const duplicating: Command[] = duplicate
    ? [
        {
          id: 'issue-duplicate',
          title: `Duplicate ${issueKey}`,
          group: 'Actions',
          action: 'editIssue',
          keywords: ['copy', 'clone', issueKey],
          run: duplicate,
        },
      ]
    : [];
  return [
    ...asking,
    ...copying,
    ...duplicating,
    {
      id: 'issue-status',
      title: `Change status of ${issueKey}…`,
      group: 'Actions',
      action: 'editIssue',
      keywords: ['status', 'move'],
      hint: statusLabel(status),
      flatten: true,
      children: BOARD_COLUMNS.filter((next) => next !== status).map((next) => ({
        id: `issue-status:${next}`,
        title: `Change status to ${statusLabel(next)}`,
        group: 'Actions',
        action: 'editIssue',
        keywords: [issueKey, 'mark', 'move'],
        hint: issueKey,
        run: () => setStatus(next),
      })),
    },
  ];
}

/**
 * The open issue's labels: add any it lacks, take off any it has, by name
 * from the palette. Nothing in a workspace with no labels, and no adding
 * once it carries the most an issue may.
 */
export function issueLabelCommands({
  issueKey,
  labels,
  current,
  setLabels,
}: {
  issueKey: string;
  labels: readonly { id: string; name: string }[];
  current: readonly string[];
  setLabels: (labelIds: string[]) => void;
}): Command[] {
  const full = current.length >= ISSUE_LABELS_MAX;
  const children = labels.flatMap((label): Command[] => {
    const has = current.includes(label.id);
    if (!has && full) return [];
    return [
      {
        id: `issue-label:${label.id}`,
        title: `${has ? 'Remove' : 'Add'} label ${label.name}`,
        group: 'Actions',
        action: 'editIssue',
        keywords: [issueKey, 'label', 'tag'],
        hint: issueKey,
        run: () =>
          setLabels(has ? current.filter((id) => id !== label.id) : [...current, label.id]),
      },
    ];
  });
  if (children.length === 0) return [];
  return [
    {
      id: 'issue-labels',
      title: `Labels of ${issueKey}…`,
      group: 'Actions',
      action: 'editIssue',
      keywords: ['label', 'labels', 'tag'],
      hint: 'L',
      flatten: true,
      children,
    },
  ];
}

/** Views a stand-up reaches for, one step from the palette instead of the filter menu. */
const QUICK_VIEWS: readonly { id: string; title: string; keywords: string[]; view: BoardFilter }[] =
  [
    {
      id: 'show-blocked',
      title: 'Show blocked issues',
      keywords: ['waiting', 'blocked by', 'held up', 'dependencies'],
      view: { blocked: 'yes' },
    },
    {
      id: 'show-stuck',
      title: 'Show stuck work',
      keywords: ['stalled', 'stale', 'slow', 'old'],
      view: { stuck: 'yes' },
    },
    {
      id: 'show-overdue',
      title: 'Show overdue issues',
      keywords: ['late', 'past due', 'deadline'],
      view: { due: 'overdue' },
    },
  ];

function quickViewCommands(narrowTo: (view: BoardFilter) => void): Command[] {
  return QUICK_VIEWS.map(({ id, title, keywords, view }) => ({
    id,
    title,
    group: 'Actions' as const,
    keywords,
    run: () => narrowTo(view),
  }));
}

/**
 * The board's saved views, each opened as it was kept (its filter, in its
 * layout); a search finds one by name without opening the list first.
 */
export function savedViewCommands(
  views: readonly { id: string; name: string }[],
  open: (viewId: string) => void,
): Command[] {
  if (views.length === 0) return [];
  return [
    {
      id: 'saved-views',
      title: 'Open a saved view…',
      group: 'Actions',
      keywords: ['view', 'views', 'saved', 'filter', 'layout'],
      hint: 'V',
      flatten: true,
      children: views.map((view) => ({
        id: `saved-view:${view.id}`,
        title: `Open view ${view.name}`,
        group: 'Actions' as const,
        keywords: ['saved view'],
        run: () => open(view.id),
      })),
    },
  ];
}

/** The board on screen: file an issue here, select several, drop the filter, see its keys. */
export function boardCommands({
  projectName,
  compose,
  selecting,
  toggleSelecting,
  filtered,
  clearFilters,
  showShortcuts,
  openTriage,
  me = null,
  narrowToAssignee,
  narrowTo,
  watch,
  planProject,
}: {
  projectName: string;
  compose: () => void;
  selecting: boolean;
  toggleSelecting: () => void;
  filtered: boolean;
  clearFilters: () => void;
  showShortcuts: () => void;
  /** Where the board has triage on: its inbox, for those who decide. */
  openTriage?: () => void;
  /** Who is signed in, for Show my issues once it is known. */
  me?: string | null;
  /** The board narrowed to one person's issues, or to nobody's (`none`). */
  narrowToAssignee?: (assignee: string) => void;
  /** The board narrowed by one more filter, every other kept as it was. */
  narrowTo?: (view: BoardFilter) => void;
  /** Whether you watch the board, once known, and the way to start or stop. */
  watch?: { watching: boolean; toggle: () => void } | undefined;
  /** The board's project planner: tasks, who does each and what waits for what. */
  planProject?: () => void;
}): Command[] {
  return [
    {
      id: 'new-issue',
      title: `New issue in ${projectName}`,
      group: 'Actions',
      action: 'newIssue',
      keywords: ['create', 'add', 'file'],
      hint: 'C',
      run: compose,
    },
    {
      id: 'select-issues',
      title: selecting ? 'Stop selecting issues' : 'Select issues',
      group: 'Actions',
      action: 'editIssue',
      keywords: ['bulk', 'several', 'many'],
      hint: 'X',
      run: toggleSelecting,
    },
    {
      id: 'board-shortcuts',
      title: 'Keyboard shortcuts',
      group: 'Actions',
      keywords: ['keys', 'help', 'hotkeys'],
      hint: '?',
      run: showShortcuts,
    },
    ...(planProject
      ? [
          {
            id: 'plan-project',
            title: `Plan a project on ${projectName}`,
            group: 'Actions' as const,
            action: 'newIssue' as const,
            keywords: [
              'planner',
              'build an app',
              'tasks',
              'dependencies',
              'roadmap',
              'who does what',
            ],
            run: planProject,
          },
        ]
      : []),
    ...(openTriage
      ? [
          {
            id: 'open-triage',
            title: `Triage for ${projectName}`,
            group: 'Actions' as const,
            // Members read the inbox; a guest suggests into it from the board.
            action: 'newIssue' as const,
            keywords: ['inbox', 'waiting', 'decide', 'suggestions'],
            run: openTriage,
          },
        ]
      : []),
    ...(narrowToAssignee && me
      ? [
          {
            id: 'show-mine',
            title: 'Show my issues',
            group: 'Actions' as const,
            keywords: ['mine', 'assigned to me', 'my work'],
            run: () => narrowToAssignee(me),
          },
        ]
      : []),
    ...(narrowToAssignee
      ? [
          {
            id: 'show-unassigned',
            title: 'Show issues nobody has taken',
            group: 'Actions' as const,
            keywords: ['unassigned', 'no one', 'nobody', 'free'],
            run: () => narrowToAssignee(NO_ASSIGNEE),
          },
        ]
      : []),
    ...(watch
      ? [
          {
            id: 'watch-board',
            title: watch.watching ? `Stop watching ${projectName}` : `Watch ${projectName}`,
            group: 'Actions' as const,
            keywords: ['follow', 'subscribe', 'notify', 'new issues', 'unwatch'],
            run: watch.toggle,
          },
        ]
      : []),
    ...(narrowTo ? quickViewCommands(narrowTo) : []),
    ...(filtered
      ? [
          {
            id: 'clear-filters',
            title: 'Clear filters',
            group: 'Actions' as const,
            keywords: ['show all', 'reset'],
            run: clearFilters,
          },
        ]
      : []),
  ];
}
