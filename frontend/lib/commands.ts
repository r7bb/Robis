import type { Role } from '@robis/shared';
import { fold } from './fold.ts';
import type { Locale } from './i18n/locales.ts';
import type { MessageKey } from './i18n/messages/en.ts';
import { translate, type Vars } from './i18n/translate.ts';
import type { PeekTarget } from './palette-peek.ts';
import { type Action, may } from './permissions.ts';
import { nearWord } from './typo-match.ts';

/**
 * The command palette's list (C2): what a command is, who may see it, and
 * how what was typed picks and orders them. No React here, so it is tested
 * on its own.
 */

const COMMAND_GROUPS = [
  // A request Sapha read from what was typed, first when there is one.
  'Sapha',
  // A meeting to join now: timely, so above all the rest.
  'Now',
  // Issues opened lately on this device, to jump back to.
  'Recent',
  'Actions',
  'Boards',
  // Places in the workspace, and the public status page.
  'Pages',
  'Issues',
  'Documents',
  'Channels',
  'People',
  'Search',
  // Asking Sapha in the words typed, when a command above matched them.
  'Or ask Sapha',
] as const;
export type CommandGroup = (typeof COMMAND_GROUPS)[number];

/** Each group's heading in the message files; the group itself is an id, never shown. */
const GROUP_NAMES: Readonly<Record<CommandGroup, MessageKey>> = {
  Sapha: 'palette.group.sapha',
  Now: 'palette.group.now',
  Recent: 'palette.group.recent',
  Actions: 'palette.group.actions',
  Boards: 'palette.group.boards',
  Pages: 'palette.group.pages',
  Issues: 'palette.group.issues',
  Documents: 'palette.group.documents',
  Channels: 'palette.group.channels',
  People: 'palette.group.people',
  Search: 'palette.group.search',
  'Or ask Sapha': 'palette.group.orAskSapha',
};

/** A group's heading in the reader's language. */
export function groupName(group: CommandGroup, locale: Locale = 'en'): string {
  return translate(locale, GROUP_NAMES[group]);
}

/**
 * A command's title in the reader's language, with its keywords. In a
 * language other than English the English title is one more keyword, so
 * a search finds the command by either name; in English nothing is added.
 */
export function titled(
  locale: Locale,
  key: MessageKey,
  vars?: Vars,
  keywords: readonly string[] = [],
): { title: string; keywords?: readonly string[] } {
  const title = translate(locale, key, vars);
  const also = locale === 'en' ? keywords : [translate('en', key, vars), ...keywords];
  return also.length > 0 ? { title, keywords: also } : { title };
}

export type Command = {
  id: string;
  title: string;
  group: CommandGroup;
  /** What the command does, if it changes anything; hidden from a role that may not. */
  action?: Action;
  /** Other words it answers to, weighed below the title. */
  keywords?: readonly string[];
  /** Quiet text on the right: where it leads, or what it is now. */
  hint?: string;
  /** The key that does the same outside the palette, drawn as a keycap beside it. */
  keys?: readonly string[];
  run?: () => void;
  /** Run with the palette left open: it shows what comes next (Sapha's card). */
  keepOpen?: boolean;
  /** A second list to choose from, in place of running. */
  children?: readonly Command[];
  /** Let a search find the children on their own ("done" finds "Change status to Done"). */
  flatten?: boolean;
  /** What Right arrow shows beside the list: an issue, a document or a person. */
  peek?: PeekTarget;
};

const START_OF_TITLE = 3;
const START_OF_WORD = 2;
const INSIDE_WORD = 1;
const NEAR_WORD = 0.4;
/** Taken off a match found only in the keywords. */
const KEYWORD_PENALTY = 0.5;

function wordScore(haystack: string, word: string): number {
  if (haystack.startsWith(word)) return START_OF_TITLE;
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (new RegExp(`[\\s\\-_/·.]${escaped}`).test(haystack)) return START_OF_WORD;
  if (haystack.includes(word)) return INSIDE_WORD;
  // One slip of the finger ("calender"): found, but below any true match.
  return nearWord(haystack, word) ? NEAR_WORD : 0;
}

/** The sum over the words typed, or 0 when any one is missing. */
function scoreIn(haystack: string, words: readonly string[]): number {
  let score = 0;
  for (const word of words) {
    const one = wordScore(haystack, word);
    if (one === 0) return 0;
    score += one;
  }
  return score;
}

/**
 * How well a title (or its keywords) matches what was typed: 0 for no match.
 * Every word typed must appear; one at the start of the title counts most,
 * then one at the start of any word, then one inside a word, then one a
 * single slip from a word (a typo of five letters or more).
 */
export function matchScore(title: string, query: string, keywords: readonly string[] = []): number {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return 1;
  const inTitle = scoreIn(fold(title), words);
  if (inTitle > 0) return inTitle;
  if (keywords.length === 0) return 0;
  const inAll = scoreIn(fold([title, ...keywords].join(' ')), words);
  if (inAll <= 0) return 0;
  // Only near (a typo) in the keywords: the faintest match of all.
  if (inAll < INSIDE_WORD) return inAll / 2;
  return Math.max(inAll - KEYWORD_PENALTY, INSIDE_WORD / 2);
}

/**
 * The commands matching `query`, best first (ties keep their order). With
 * nothing typed, the list as given. A parent that matches stands for its
 * children; one marked `flatten` also lets a child be found on its own.
 */
export function rankCommands(commands: readonly Command[], query: string): Command[] {
  if (!query.trim()) return [...commands];
  const scored: { command: Command; score: number; order: number }[] = [];
  for (const command of commands) {
    const score = matchScore(command.title, query, command.keywords);
    if (score > 0) {
      scored.push({ command, score, order: scored.length });
      continue;
    }
    if (!command.flatten) continue;
    for (const child of command.children ?? []) {
      const childScore = matchScore(child.title, query, child.keywords);
      if (childScore > 0) scored.push({ command: child, score: childScore, order: scored.length });
    }
  }
  return scored.sort((a, b) => b.score - a.score || a.order - b.order).map((s) => s.command);
}

/** At most this many of one group, so one long list cannot push out the rest. */
export const GROUP_CAP = 6;
/** What shows before anything is typed: things to do and places to go. */
const BROWSING_GROUPS: readonly CommandGroup[] = ['Now', 'Recent', 'Actions', 'Boards'];

/**
 * The list as shown: in fixed group order, each group capped, keeping the
 * order within a group. While `browsing` (nothing typed, top of the
 * palette) only actions and boards show; people and channels wait for a
 * name.
 */
export function arrangeCommands(
  commands: readonly Command[],
  { browsing }: { browsing: boolean },
): { group: CommandGroup; commands: Command[] }[] {
  return COMMAND_GROUPS.filter((group) => !browsing || BROWSING_GROUPS.includes(group))
    .map((group) => ({
      group,
      commands: commands.filter((c) => c.group === group).slice(0, GROUP_CAP),
    }))
    .filter((section) => section.commands.length > 0);
}

/**
 * What this role may see: a command whose action it may not take is gone,
 * the same check its button makes (see `may`). Children are checked too,
 * and a parent left with nothing to choose is dropped.
 */
export function allowedCommands(commands: readonly Command[], role: Role | undefined): Command[] {
  const allowed: Command[] = [];
  for (const command of commands) {
    if (command.action && !may(role, command.action)) continue;
    if (!command.children) {
      allowed.push(command);
      continue;
    }
    const children = allowedCommands(command.children, role);
    if (children.length > 0) allowed.push({ ...command, children });
  }
  return allowed;
}

type KeyLike = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
};

/** Ctrl K, or Cmd K on a Mac; nothing with Alt or Shift held as well. */
export function isPaletteShortcut(event: KeyLike): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === 'k'
  );
}

/**
 * Asking Sapha in the words typed is a paid question, so when the words
 * matched a command it waits at the end, and Enter runs what matched. With nothing matched it leads. A request Sapha read itself,
 * checked and free, is not moved.
 */
export function yieldAsk(sapha: readonly Command[], matched: boolean): Command[] {
  if (!matched) return [...sapha];
  return sapha.map((command) =>
    command.id === 'sapha-ask' ? { ...command, group: 'Or ask Sapha' } : command,
  );
}
