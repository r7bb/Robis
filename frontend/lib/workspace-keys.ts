import type { Role } from '@robis/shared';
import { type Action, may } from './permissions.ts';

/**
 * The shortcuts that work on any workspace page, for the list `?` opens
 * there (a board lists its own as well). Only what this role may do, so
 * the list cannot promise a key that does nothing. No React here.
 */

export type AnywhereShortcut = {
  does: string;
  /** The keys as drawn; `mod` is Command on a Mac and Ctrl elsewhere. */
  keys: readonly string[];
  action?: Action;
};

const ANYWHERE: readonly AnywhereShortcut[] = [
  { does: 'The palette', keys: ['mod', 'K'] },
  { does: 'Search', keys: ['/'] },
  { does: 'New issue', keys: ['C'], action: 'newIssue' },
  { does: 'Focus mode: hide the side panels', keys: ['\\'] },
  { does: 'Open or close the chat', keys: ['Ctrl', '`'] },
  { does: 'Chat room before or after this one', keys: ['Alt', '↑', '↓'] },
  { does: 'Next chat room with messages waiting', keys: ['Alt', 'Shift', '↓'] },
  { does: 'Mark every chat room read', keys: ['Shift', 'Esc'] },
  { does: 'A chat message’s actions (or right-click it)', keys: ['Shift', 'F10'] },
  { does: 'These shortcuts', keys: ['?'] },
];

export function anywhereShortcuts(role: Role | undefined): AnywhereShortcut[] {
  return ANYWHERE.filter((shortcut) => !shortcut.action || may(role, shortcut.action));
}

type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
};

/** ? alone (Shift is how it is typed), not held down. */
export function isHelpKey(event: KeyLike): boolean {
  return event.key === '?' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.repeat;
}

/** / alone, as GitHub, Linear and Slack have it: to the search box. */
export function isSearchKey(event: KeyLike): boolean {
  return event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !event.repeat;
}

/**
 * Alt-Up and Alt-Down, as Slack has it: the chat room before (-1) or after
 * (1) the open one, along the tabs; null for any other key. Held down, it
 * keeps stepping. With Shift it is the next waiting room instead.
 */
export function roomStepOf(event: KeyLike & { shiftKey: boolean }): 1 | -1 | null {
  if (!event.altKey || event.shiftKey || event.metaKey || event.ctrlKey) return null;
  if (event.key === 'ArrowDown') return 1;
  if (event.key === 'ArrowUp') return -1;
  return null;
}

/** Alt-Shift-Down, as Slack has it: on to the next room with messages waiting. */
export function isNextUnreadKey(event: KeyLike & { shiftKey: boolean }): boolean {
  return (
    event.key === 'ArrowDown' && event.altKey && event.shiftKey && !event.metaKey && !event.ctrlKey
  );
}

/** Shift-Escape, as Slack has it: every chat room read at once. Escape alone still closes things. */
export function isMarkAllReadKey(event: KeyLike & { shiftKey: boolean }): boolean {
  return (
    event.key === 'Escape' &&
    event.shiftKey &&
    !event.altKey &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.repeat
  );
}
