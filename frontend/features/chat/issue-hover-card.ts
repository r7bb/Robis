import { type IssueStatus, isClosed } from '@robis/shared';
import { type DueTone, describeDue } from '../../lib/due-date.ts';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { STATUS_NAMES, statusLabel } from '../../lib/status-names.ts';

/**
 * What the card over an issue key in chat says (REL-4): the issue's title,
 * where it stands, who has it, when it is due and whether it waits on
 * another. Pure, so the words and where the card goes are tested apart
 * from the screen (issue-hover-card.tsx draws it).
 */

/** How long a pointer rests on a key before its card opens, so passing over does nothing. */
export const HOVER_OPEN_DELAY_MS = 300;
/** How long a fetched issue is trusted before the card asks again. */
export const HOVER_STALE_MS = 30_000;
/** The card's width, in pixels (Tailwind's `w-72`). */
export const CARD_WIDTH = 288;
/** About how tall the card stands, to tell whether it fits under the key. */
const CARD_TALL = 150;
/** The gap between the key and the card, and the least margin from the screen's edges. */
const GAP = 6;

/** The parts of an issue the card reads. */
export type CardIssue = {
  key: string;
  title: string;
  status: IssueStatus;
  assigneeId: string | null;
  dueOn: string | null;
};

export type IssueCardFacts = {
  key: string;
  title: string;
  /** The status as its column heading says it. */
  status: string;
  /** Who has it, or that nobody does. */
  assignee: string;
  /** When it is due, and how loudly to say so; null for no due day. */
  due: { text: string; tone: DueTone } | null;
  /** Whether it still waits on an issue that is not finished. */
  blocked: boolean;
};

/** Said when the issue has nobody on it. */
export const NOBODY = 'Nobody has it';
/** Said when the issue's assignee is no longer among the workspace's members. */
export const SOMEONE_GONE = 'Someone no longer here';

/**
 * The card's facts from the issue, its assignee's name (null when not a
 * member, or not known) and what it waits on, if that has been read.
 * Finished work is never overdue, as on its card on the board.
 */
export function issueCardFacts(
  issue: CardIssue,
  assigneeName: string | null,
  waitsOn: readonly { status: IssueStatus }[] | undefined,
  today: string,
  locale: Locale = 'en',
): IssueCardFacts {
  const assignee =
    issue.assigneeId === null
      ? translate(locale, 'hover.nobody')
      : (assigneeName ?? translate(locale, 'hover.someoneGone'));
  return {
    key: issue.key,
    title: issue.title,
    status: Object.hasOwn(STATUS_NAMES, issue.status)
      ? statusLabel(issue.status, locale)
      : issue.status,
    assignee,
    due: issue.dueOn ? describeDue(issue.dueOn, today, isClosed(issue.status)) : null,
    blocked: (waitsOn ?? []).some((blocker) => !isClosed(blocker.status)),
  };
}

/** Where the card goes on screen: fixed, with either its top or its bottom set. */
export type CardPlace = { left: number; top?: number; bottom?: number };

/**
 * The card's place beside the key's box: under it when it fits, over it
 * when the key sits low on the screen, and never past either side.
 */
export function cardPlace(
  key: { left: number; top: number; bottom: number },
  viewport: { width: number; height: number },
  width = CARD_WIDTH,
): CardPlace {
  const left = Math.max(GAP, Math.min(key.left, viewport.width - width - GAP));
  const fitsBelow = key.bottom + GAP + CARD_TALL <= viewport.height;
  if (fitsBelow || key.top - GAP - CARD_TALL < 0) return { left, top: key.bottom + GAP };
  return { left, bottom: viewport.height - key.top + GAP };
}
