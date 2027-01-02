import { BOARD_COLUMNS, type IssuePriority, type IssueStatus } from '@robis/shared';
import { PRIORITY_KEY } from '../../lib/board-keys.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { moveChoices, priorityChoices } from './held-card.ts';

/** A card as its menu needs it. */
export type MenuCard = {
  id: string;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId: string | null;
  /** Made offline and not yet saved: nothing to link to or take. */
  pending?: boolean;
  /** Its key and title, for the branch name it offers to copy. */
  key?: string;
  title?: string;
};

/** What the board does for each choice. */
export type CardActs = {
  open: () => void;
  openNewTab: () => void;
  /** Settles once the link is on the clipboard, or could not be put there. */
  copyLink: () => Promise<unknown>;
  /** The same for its git branch name; not offered where the board cannot name one. */
  copyBranch?: () => Promise<unknown>;
  move: (status: IssueStatus) => void;
  priority: (priority: IssuePriority) => void;
  take: () => void;
};

export type CardChoice = {
  label: string;
  /** The heading it sits under; none for the first few. */
  group?: string;
  /** The card's own column or priority. */
  pressed?: boolean;
  /** What it says, a moment, once done (Link copied), or if it could not be. */
  done?: string;
  failed?: string;
  /** The board key that does the same, printed beside it (I, 2, P then 1). */
  keys?: readonly string[];
  run: () => unknown;
};

/** The number key that moves a card to a column, for the four built-in ones. */
function statusKeys(status: IssueStatus): readonly string[] | undefined {
  const at = BOARD_COLUMNS.indexOf(status);
  return at < 0 ? undefined : [String(at + 1)];
}

const NOTHING = () => {};

/**
 * A card's menu on a right click, as its held menu on a phone has it:
 * open it (here or in a new tab), take it or give it back, copy its link
 * or its branch name, then each column to move it to and each priority, its own marked.
 * Choosing where it already is changes nothing.
 */
export function cardChoices(
  card: MenuCard,
  columns: readonly IssueStatus[],
  me: string | null,
  names: { status: (s: IssueStatus) => string; priority: (p: IssuePriority) => string },
  acts: CardActs,
  /** May change cards: move them, set their priority, take them. */
  editable = true,
  locale: Locale = 'en',
): CardChoice[] {
  const saved = !card.pending;
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const first: CardChoice[] = [
    { label: say('card.open'), keys: ['Enter'], run: acts.open },
    ...(saved ? [{ label: say('card.openNewTab'), run: acts.openNewTab }] : []),
    ...(saved && me && editable
      ? [
          {
            label: say(card.assigneeId === me ? 'card.giveBack' : 'card.takeIt'),
            keys: ['I'],
            run: acts.take,
          },
        ]
      : []),
    ...(saved
      ? [
          {
            label: say('card.copyLink'),
            keys: ['Y'],
            run: acts.copyLink,
            done: say('card.linkCopied'),
            failed: say('card.copyFailed'),
          },
        ]
      : []),
    ...(saved && acts.copyBranch
      ? [
          {
            label: say('card.copyBranch'),
            keys: ['Shift', 'Y'],
            run: acts.copyBranch,
            done: say('card.branchCopied'),
            failed: say('card.copyFailed'),
          },
        ]
      : []),
  ];
  const moves = moveChoices(columns, card.status).map(({ status, here }) => ({
    label: names.status(status),
    group: say('card.moveTo'),
    pressed: here,
    keys: statusKeys(status),
    run: here ? NOTHING : () => acts.move(status),
  }));
  const priorities = priorityChoices(card.priority).map(({ priority, here }) => ({
    label: names.priority(priority),
    group: say('card.priority'),
    pressed: here,
    keys: ['P', PRIORITY_KEY[priority]],
    run: here ? NOTHING : () => acts.priority(priority),
  }));
  return editable ? [...first, ...moves, ...priorities] : first;
}
