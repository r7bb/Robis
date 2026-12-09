/**
 * Single keys on an issue's own page, as Linear and GitHub have them:
 * S stars it, W watches it, I gives it to you (or takes you off it), Y
 * copies its link and Shift-Y its branch name.
 * The page says which was pressed; each button listens for its own. No React.
 */

export type IssueKeyAction = 'star' | 'watch' | 'assign-me' | 'copy-link' | 'copy-branch';

/** Said on the window, with the action, when an issue page's key is pressed. */
export const ISSUE_KEY = 'robis:issue-key';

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
    case 'y':
      return 'copy-link';
    case 'Y':
      return 'copy-branch';
    default:
      return null;
  }
}

/** The issue page's keys as the ? list shows them, from the same table as above. */
export const ISSUE_PAGE_SHORTCUTS: readonly { does: string; keys: readonly string[] }[] = [
  { does: 'Star or unstar it', keys: ['S'] },
  { does: 'Watch it, or stop', keys: ['W'] },
  { does: 'Give it to yourself, or take yourself off it', keys: ['I'] },
  { does: 'Copy its link', keys: ['Y'] },
  { does: 'Copy its branch name', keys: ['Shift', 'Y'] },
];
