import { BOARD_COLUMNS, type IssuePriority, type IssueStatus, type Role } from '@robis/shared';
import { type Action, may } from './permissions.ts';

/**
 * The board's single-key shortcuts (C2): the table the help overlay shows,
 * which key means what, and where focus goes between cards. No React here.
 */

export type BoardKeyId =
  | 'compose'
  | 'next'
  | 'previous'
  | 'left'
  | 'right'
  | 'open'
  | 'menu'
  | 'status'
  | 'lift'
  | 'select'
  | 'assign-me'
  | 'copy-link'
  | 'copy-branch'
  | 'priority'
  | 'delete'
  | 'filter'
  | 'views'
  | 'palette'
  | 'help'
  | 'escape';

export type BoardShortcut = {
  id: BoardKeyId;
  /** The keys as the help overlay draws them. */
  keys: readonly string[];
  does: string;
  section: 'Cards' | 'Board';
  /** Needs this action, the same check as the button that does it. */
  action?: Action;
};

export const BOARD_SHORTCUTS: readonly BoardShortcut[] = [
  { id: 'compose', keys: ['C'], does: 'New issue', section: 'Board', action: 'newIssue' },
  {
    id: 'next',
    keys: ['J'],
    does: 'Next card down, or the next issue in the peek',
    section: 'Cards',
  },
  {
    id: 'previous',
    keys: ['K'],
    does: 'Card above, or the issue above in the peek',
    section: 'Cards',
  },
  { id: 'left', keys: ['H'], does: 'Card in the column to the left', section: 'Cards' },
  { id: 'right', keys: ['L'], does: 'Card in the column to the right', section: 'Cards' },
  { id: 'open', keys: ['Enter'], does: 'Open the card', section: 'Cards' },
  {
    id: 'menu',
    keys: ['Shift', 'F10'],
    does: 'Its menu: open, move, priority (or right-click it)',
    section: 'Cards',
  },
  {
    id: 'status',
    keys: ['1', '2', '3', '4'],
    does: 'Move it to To do, In progress, In review or Done',
    section: 'Cards',
    action: 'editIssue',
  },
  {
    id: 'lift',
    keys: ['M'],
    does: 'Pick it up; arrows move it, Space puts it down',
    section: 'Cards',
    action: 'editIssue',
  },
  {
    id: 'select',
    keys: ['X'],
    does: 'Select it for a change to several',
    section: 'Cards',
    action: 'editIssue',
  },
  {
    id: 'assign-me',
    keys: ['I'],
    does: 'Give it to yourself, or take yourself off it',
    section: 'Cards',
    action: 'editIssue',
  },
  { id: 'copy-link', keys: ['Y'], does: 'Copy its link', section: 'Cards' },
  {
    id: 'copy-branch',
    keys: ['Shift', 'Y'],
    does: 'Copy its branch name, for a pull request',
    section: 'Cards',
  },
  {
    id: 'priority',
    keys: ['P', '1'],
    does: 'Its priority: P, then 1 urgent, 2 high, 3 medium, 4 low, or 0 none',
    section: 'Cards',
    action: 'editIssue',
  },
  {
    id: 'delete',
    keys: ['Delete', '⌫'],
    does: 'Delete it, after you confirm',
    section: 'Cards',
    action: 'deleteIssue',
  },
  { id: 'filter', keys: ['F'], does: 'Filter the board', section: 'Board' },
  {
    id: 'views',
    keys: ['V'],
    does: 'Saved views, or the filters while there are none',
    section: 'Board',
  },
  { id: 'palette', keys: ['/'], does: 'Search or run a command', section: 'Board' },
  { id: 'help', keys: ['?'], does: 'These shortcuts', section: 'Board' },
  { id: 'escape', keys: ['Esc'], does: 'Stop selecting', section: 'Board', action: 'editIssue' },
];

const LETTERS: Record<string, BoardKeyId> = {
  c: 'compose',
  j: 'next',
  k: 'previous',
  h: 'left',
  l: 'right',
  m: 'lift',
  x: 'select',
  i: 'assign-me',
  p: 'priority',
  f: 'filter',
  v: 'views',
};

const KEYS: Record<string, BoardKeyId> = {
  // Y and Shift-Y apart, as on the issue's page: its link, its branch name.
  y: 'copy-link',
  Y: 'copy-branch',
  Delete: 'delete',
  Backspace: 'delete',
  '/': 'palette',
  '?': 'help',
  Escape: 'escape',
};

type KeyLike = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean };

/** After P, the number pressed: Linear's order, 1 the most urgent, 0 none. */
const PRIORITY_KEYS: Record<string, IssuePriority> = {
  '0': 'NONE',
  '1': 'URGENT',
  '2': 'HIGH',
  '3': 'MEDIUM',
  '4': 'LOW',
};

/** The number that names each priority after P, as the menus print it. */
export const PRIORITY_KEY: Readonly<Record<IssuePriority, string>> = Object.fromEntries(
  Object.entries(PRIORITY_KEYS).map(([key, priority]) => [priority, key]),
) as Record<IssuePriority, string>;

/** The priority a number names just after P, or null for a key that names none. */
export function priorityAfterP(key: string): IssuePriority | null {
  return PRIORITY_KEYS[key] ?? null;
}

/** How long after P a number still means a priority, in milliseconds. */
export const PRIORITY_WAIT_MS = 1500;

export type BoardKeyPress = { id: BoardKeyId; status?: IssueStatus; priority?: IssuePriority };

/**
 * The shortcut a key press means, or null. Never with Ctrl, Cmd or Alt held,
 * which belong to the browser and the palette. Enter opens a card from the
 * card itself, so it is not a board-wide key. `afterP`: P was just pressed,
 * so a number names a priority (P alone is `priority` with none yet).
 */
export function boardKeyFor(event: KeyLike, afterP = false): BoardKeyPress | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  // Just after P a number is a priority, not a column; any other key is itself.
  if (afterP && /^[0-9]$/.test(event.key)) {
    const priority = priorityAfterP(event.key);
    return priority ? { id: 'priority', priority } : null;
  }
  const column = /^[1-9]$/.test(event.key) ? BOARD_COLUMNS[Number(event.key) - 1] : undefined;
  if (column) return { id: 'status', status: column };
  const id = LETTERS[event.key.toLowerCase()] ?? KEYS[event.key];
  return id ? { id } : null;
}

/** Who a card goes to when you press I on it: you, unless it is yours already, then nobody. */
export function assignMeNext(current: string | null, me: string): string | null {
  return current === me ? null : me;
}

/** What I last sent for a card, and the assignee the board showed when it did. */
export type SentAssignee = { from: string | null; to: string | null };

/**
 * The assignee I acts on: what it last sent, while the board still shows the
 * one that replaced, so I twice before the board reads again takes you off
 * rather than on again. Once the board shows anything else, it is believed.
 */
export function assigneeSeen(current: string | null, sent: SentAssignee | undefined) {
  return sent && sent.from === current ? sent.to : current;
}

/** The shortcuts this role may use, in the help's order. */
export function shortcutsFor(role: Role | undefined): BoardShortcut[] {
  return BOARD_SHORTCUTS.filter((s) => !s.action || may(role, s.action));
}

/**
 * The card to focus after a step from `current`: down or up its column,
 * stopping at the ends, or across to the next column with cards in it, at
 * the same height or its last card. From no card (or one that has gone),
 * the first card on the board.
 */
export function stepCard(
  columns: readonly (readonly string[])[],
  current: string | null,
  step: 'next' | 'previous' | 'left' | 'right',
): string | null {
  const col = current ? columns.findIndex((c) => c.includes(current)) : -1;
  if (col < 0) return columns.find((c) => c.length > 0)?.[0] ?? null;
  const cards = columns[col]!;
  const row = cards.indexOf(current!);
  if (step === 'next') return cards[Math.min(row + 1, cards.length - 1)]!;
  if (step === 'previous') return cards[Math.max(row - 1, 0)]!;
  const direction = step === 'left' ? -1 : 1;
  for (let at = col + direction; at >= 0 && at < columns.length; at += direction) {
    const there = columns[at]!;
    if (there.length > 0) return there[Math.min(row, there.length - 1)]!;
  }
  return current;
}

/**
 * The issue to show next in the peek, a step from the one peeked (J, K, H,
 * L with focus in it), or null to stay: at a column's end, or for an issue
 * not on the board as shown, rather than jumping to the first card.
 */
export function stepFromPeek(
  columns: readonly (readonly string[])[],
  peeked: string,
  step: 'next' | 'previous' | 'left' | 'right',
): string | null {
  if (!columns.some((column) => column.includes(peeked))) return null;
  const next = stepCard(columns, peeked, step);
  return next && next !== peeked ? next : null;
}
