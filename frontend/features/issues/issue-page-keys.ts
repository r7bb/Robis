import type { IssuePriority } from '@robis/shared';
import { priorityAfterP } from '../../lib/board-keys.ts';
import { keyLines } from '../../lib/key-lines.ts';

/**
 * Single keys on an issue's own page, as Linear and GitHub have them:
 * S stars it, W watches it, I gives it to you (or takes you off it), P then
 * a number sets its priority, L opens its labels, Y copies its link and Shift-Y its branch name,
 * R answers in a comment (quoting what is selected), E edits the description and
 * B goes to what it waits on, to add one.
 * The page says which was pressed; each button listens for its own. No React.
 */

export type IssueKeyAction =
  | 'star'
  | 'watch'
  | 'assign-me'
  | 'priority'
  | 'labels'
  | 'copy-link'
  | 'copy-branch'
  | 'reply'
  | 'edit-description'
  | 'blocked-by';

/** Said on the window, with the action, when an issue page's key is pressed. */
export const ISSUE_KEY = 'robis:issue-key';

/** Said on the window, with the priority, when P and then a number are pressed. */
export const ISSUE_PRIORITY_KEY = 'robis:issue-priority-key';

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
};

/** What a key press asks of the issue, or null for a key that is not one of these. */
export function issueKeyAction(event: KeyLike): IssueKeyAction | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return null;
  switch (event.key) {
    case 's':
    case 'S':
      return 'star';
    case 'w':
    case 'W':
      return 'watch';
    case 'i':
    case 'I':
      return 'assign-me';
    case 'p':
    case 'P':
      return 'priority';
    case 'l':
    case 'L':
      return 'labels';
    case 'y':
      return 'copy-link';
    case 'Y':
      return 'copy-branch';
    case 'r':
    case 'R':
      return 'reply';
    case 'e':
    case 'E':
      return 'edit-description';
    case 'b':
    case 'B':
      return 'blocked-by';
    default:
      return null;
  }
}

/** The issue page's keys as the ? list shows them, from the same table as above, in each language. */
export const issuePageShortcuts = keyLines([
  { word: 'keys.issue.star', keys: ['S'] },
  { word: 'keys.issue.watch', keys: ['W'] },
  { word: 'keys.does.assignMe', keys: ['I'] },
  { word: 'keys.does.priority', keys: ['P', '1'] },
  { word: 'keys.issue.labels', keys: ['L'] },
  { word: 'keys.issue.copyLink', keys: ['Y'] },
  { word: 'keys.issue.copyBranch', keys: ['Shift', 'Y'] },
  { word: 'keys.issue.reply', keys: ['R'] },
  { word: 'keys.issue.edit', keys: ['E'] },
  { word: 'keys.issue.blockedBy', keys: ['B'] },
]);

/** The same in English. */
export const ISSUE_PAGE_SHORTCUTS = issuePageShortcuts();

/**
 * What a key does on an issue, given whether P was just pressed: a
 * priority (P then a number), a wait for that number (P alone), one of the
 * other keys, or nothing.
 */
export function issueKeyOutcome(
  event: KeyLike,
  afterP: boolean,
):
  | { kind: 'priority'; priority: IssuePriority }
  | { kind: 'wait' }
  | { kind: 'action'; action: IssueKeyAction }
  | null {
  const priority = afterP ? priorityAfterP(event.key) : null;
  if (priority) return { kind: 'priority', priority };
  const action = issueKeyAction(event);
  if (!action) return null;
  return action === 'priority' ? { kind: 'wait' } : { kind: 'action', action };
}
