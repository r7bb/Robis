import {
  BOARD_COLUMNS,
  type BoardColumn,
  type BoardFilter,
  ISSUE_LABELS_MAX,
  type IssueStatus,
  NO_ASSIGNEE,
} from '@robis/shared';
import { type Command, titled } from './commands.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
import { STATUS_NAMES } from './status-names.ts';

/**
 * The commands a page adds to the palette (C2) while it is on screen. Each
 * names the action its button needs, so the palette hides it exactly when
 * the page hides the button.
 */

/** The usual columns, for a board with no statuses of its own. */
const USUAL_COLUMNS: readonly BoardColumn[] = BOARD_COLUMNS.map((status) => ({
  key: status,
  status,
  stateId: null,
  name: null,
  colour: null,
}));

/** The open issue: move it to any other status, its board's own among them. */
export function issueCommands({
  issueKey,
  status,
  statusLabel,
  setStatus,
  columns = USUAL_COLUMNS,
  current = status,
  setColumn,
  askSapha,
  copyLink,
  duplicate,
  locale = 'en',
}: {
  issueKey: string;
  status: IssueStatus;
  statusLabel: (status: IssueStatus) => string;
  setStatus: (status: IssueStatus) => void;
  /** Its board's columns, its own statuses among them (board-states.ts); the usual ones if left out. */
  columns?: readonly BoardColumn[];
  /** The column it is in, by key; its status if left out. */
  current?: string;
  /** Moves it to a column; a column's status alone through `setStatus` if left out. */
  setColumn?: (column: BoardColumn) => void;
  /** Opens Sapha's panel about this issue; left out where Sapha cannot answer. */
  askSapha?: () => void;
  /** Copies the link to this issue's page. */
  copyLink?: () => void;
  /** Files a copy of this issue as new work. */
  duplicate?: () => void;
  /** The reader's language for the titles. */
  locale?: Locale;
}): Command[] {
  const asking: Command[] = askSapha
    ? [
        {
          // No action: asking changes nothing, so anyone who can read the issue may.
          id: 'issue-ask-sapha',
          ...titled(locale, 'palette.askSaphaAbout', { key: issueKey }, ['assistant', issueKey]),
          group: 'Actions',
          run: askSapha,
        },
      ]
    : [];
  const copying: Command[] = copyLink
    ? [
        {
          // No action: a link shows only what its reader may already read.
          id: 'issue-copy-link',
          ...titled(locale, 'palette.copyLink', { key: issueKey }, [
            'share',
            'url',
            'address',
            issueKey,
          ]),
          group: 'Actions',
          keys: ['Y'],
          run: copyLink,
        },
      ]
    : [];
  const duplicating: Command[] = duplicate
    ? [
        {
          id: 'issue-duplicate',
          ...titled(locale, 'palette.duplicate', { key: issueKey }, ['copy', 'clone', issueKey]),
          group: 'Actions',
          action: 'editIssue',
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
      ...titled(locale, 'palette.statusOf', { key: issueKey }, ['status', 'move']),
      group: 'Actions',
      action: 'editIssue',
      hint: nameOf(columns.find((column) => column.key === current)) ?? statusLabel(status),
      flatten: true,
      children: columns
        .filter((next) => next.key !== current)
        .map((next) => ({
          id: `issue-status:${next.key}`,
          title: translate(locale, 'palette.statusTo', {
            status: nameOf(next) ?? statusLabel(next.status),
          }),
          // In another language the English title too, so "done" still finds Hecho;
          // a board's own status is found by its name as written.
          keywords: [
            ...(locale === 'en' || next.name
              ? []
              : [translate('en', 'palette.statusTo', { status: STATUS_NAMES[next.status] })]),
            issueKey,
            'mark',
            'move',
          ],
          group: 'Actions',
          action: 'editIssue',
          hint: issueKey,
          run: () => (setColumn ? setColumn(next) : setStatus(next.status)),
        })),
    },
  ];
}

/** A column's own name, for one of the board's own statuses; none for a built-in one. */
const nameOf = (column: BoardColumn | undefined) => column?.name ?? undefined;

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
  locale = 'en',
}: {
  issueKey: string;
  labels: readonly { id: string; name: string }[];
  current: readonly string[];
  setLabels: (labelIds: string[]) => void;
  locale?: Locale;
}): Command[] {
  const full = current.length >= ISSUE_LABELS_MAX;
  const children = labels.flatMap((label): Command[] => {
    const has = current.includes(label.id);
    if (!has && full) return [];
    return [
      {
        id: `issue-label:${label.id}`,
        ...titled(locale, has ? 'palette.removeLabel' : 'palette.addLabel', { name: label.name }, [
          issueKey,
          'label',
          'tag',
        ]),
        group: 'Actions',
        action: 'editIssue',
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
      ...titled(locale, 'palette.labelsOf', { key: issueKey }, ['label', 'labels', 'tag']),
      group: 'Actions',
      action: 'editIssue',
      keys: ['L'],
      flatten: true,
      children,
    },
  ];
}

/** Views a stand-up reaches for, one step from the palette instead of the filter menu. */
const QUICK_VIEWS: readonly {
  id: string;
  title: MessageKey;
  keywords: string[];
  view: BoardFilter;
}[] = [
  {
    id: 'show-blocked',
    title: 'palette.showBlocked',
    keywords: ['waiting', 'blocked by', 'held up', 'dependencies'],
    view: { blocked: 'yes' },
  },
  {
    id: 'show-stuck',
    title: 'palette.showStuck',
    keywords: ['stalled', 'stale', 'slow', 'old'],
    view: { stuck: 'yes' },
  },
  {
    id: 'show-overdue',
    title: 'palette.showOverdue',
    keywords: ['late', 'past due', 'deadline'],
    view: { due: 'overdue' },
  },
];

function quickViewCommands(narrowTo: (view: BoardFilter) => void, locale: Locale): Command[] {
  return QUICK_VIEWS.map(({ id, title, keywords, view }) => ({
    id,
    ...titled(locale, title, undefined, keywords),
    group: 'Actions' as const,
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
  locale: Locale = 'en',
): Command[] {
  if (views.length === 0) return [];
  return [
    {
      id: 'saved-views',
      ...titled(locale, 'palette.openSavedView', undefined, [
        'view',
        'views',
        'saved',
        'filter',
        'layout',
      ]),
      group: 'Actions',
      keys: ['V'],
      flatten: true,
      children: views.map((view) => ({
        id: `saved-view:${view.id}`,
        ...titled(locale, 'palette.openView', { name: view.name }, ['saved view']),
        group: 'Actions' as const,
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
  locale = 'en',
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
  /** The reader's language for the titles. */
  locale?: Locale;
}): Command[] {
  const name = { name: projectName };
  return [
    {
      id: 'new-issue',
      ...titled(locale, 'palette.newIssueIn', name, ['create', 'add', 'file']),
      group: 'Actions',
      action: 'newIssue',
      keys: ['C'],
      run: compose,
    },
    {
      id: 'select-issues',
      ...titled(locale, selecting ? 'palette.stopSelecting' : 'palette.select', undefined, [
        'bulk',
        'several',
        'many',
      ]),
      group: 'Actions',
      action: 'editIssue',
      keys: ['X'],
      run: toggleSelecting,
    },
    {
      id: 'board-shortcuts',
      ...titled(locale, 'keys.title', undefined, ['keys', 'help', 'hotkeys']),
      group: 'Actions',
      keys: ['?'],
      run: showShortcuts,
    },
    ...(planProject
      ? [
          {
            id: 'plan-project',
            ...titled(locale, 'palette.planProject', name, [
              'planner',
              'build an app',
              'tasks',
              'dependencies',
              'roadmap',
              'who does what',
            ]),
            group: 'Actions' as const,
            action: 'newIssue' as const,
            run: planProject,
          },
        ]
      : []),
    ...(openTriage
      ? [
          {
            id: 'open-triage',
            ...titled(locale, 'palette.triage', name, [
              'inbox',
              'waiting',
              'decide',
              'suggestions',
            ]),
            group: 'Actions' as const,
            // Members read the inbox; a guest suggests into it from the board.
            action: 'newIssue' as const,
            run: openTriage,
          },
        ]
      : []),
    ...(narrowToAssignee && me
      ? [
          {
            id: 'show-mine',
            ...titled(locale, 'palette.showMine', undefined, ['mine', 'assigned to me', 'my work']),
            group: 'Actions' as const,
            run: () => narrowToAssignee(me),
          },
        ]
      : []),
    ...(narrowToAssignee
      ? [
          {
            id: 'show-unassigned',
            ...titled(locale, 'palette.showUnassigned', undefined, [
              'unassigned',
              'no one',
              'nobody',
              'free',
            ]),
            group: 'Actions' as const,
            run: () => narrowToAssignee(NO_ASSIGNEE),
          },
        ]
      : []),
    ...(watch
      ? [
          {
            id: 'watch-board',
            ...titled(locale, watch.watching ? 'palette.stopWatching' : 'palette.watch', name, [
              'follow',
              'subscribe',
              'notify',
              'new issues',
              'unwatch',
            ]),
            group: 'Actions' as const,
            run: watch.toggle,
          },
        ]
      : []),
    ...(narrowTo ? quickViewCommands(narrowTo, locale) : []),
    ...(filtered
      ? [
          {
            id: 'clear-filters',
            ...titled(locale, 'palette.clearFilters', undefined, ['show all', 'reset']),
            group: 'Actions' as const,
            run: clearFilters,
          },
        ]
      : []),
  ];
}
