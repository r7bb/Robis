import type { Role } from '@robis/shared';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate } from './i18n/translate.ts';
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

/** Each as written: what it does by its message key. */
const ANYWHERE: readonly (Omit<AnywhereShortcut, 'does'> & { word: MessageKey })[] = [
  { word: 'keys.any.palette', keys: ['mod', 'K'] },
  { word: 'keys.any.search', keys: ['/'] },
  { word: 'keys.does.compose', keys: ['C'], action: 'newIssue' },
  { word: 'keys.any.focus', keys: ['\\'] },
  { word: 'keys.any.chat', keys: ['Ctrl', '`'] },
  { word: 'keys.any.room', keys: ['Alt', '↑', '↓'] },
  { word: 'keys.any.nextUnread', keys: ['Alt', 'Shift', '↓'] },
  { word: 'keys.any.markAllRead', keys: ['Shift', 'Esc'] },
  { word: 'keys.any.messageActions', keys: ['Shift', 'F10'] },
  { word: 'keys.does.help', keys: ['?'] },
];

/** What this role may do from any page, in the reader's language. */
export function anywhereShortcuts(
  role: Role | undefined,
  locale: Locale = 'en',
): AnywhereShortcut[] {
  return ANYWHERE.filter((shortcut) => !shortcut.action || may(role, shortcut.action)).map(
    ({ word, ...shortcut }) => ({ ...shortcut, does: translate(locale, word) }),
  );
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
