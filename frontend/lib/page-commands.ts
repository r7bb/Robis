import { BOARD_COLUMNS, type IssueStatus, NO_ASSIGNEE } from '@robis/shared';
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
