import type { contracts, ResponseOf } from '@robis/shared';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';

export type ActionsArising = ResponseOf<(typeof contracts)['meetingActions.arising']>;
export type ArisingAction = ActionsArising['actions'][number];

type Mark = 'open' | 'done' | 'canceled' | 'hidden' | 'missing';

/**
 * How an action stands, in one word: as its issue stands, or, for a
 * follow-up never made into one, as its line is ticked or not.
 */
export function actionMark(action: ArisingAction): Mark {
  if (action.issue) return action.issue.state;
  return action.doneInNotes ? 'done' : 'open';
}

/** The word for each mark. */
export const MARK_LABEL: Record<Mark, MessageKey> = {
  open: 'meetingActions.state.open',
  done: 'meetingActions.state.done',
  canceled: 'meetingActions.state.canceled',
  hidden: 'meetingActions.state.hidden',
  missing: 'meetingActions.state.missing',
};

/** Open work stands out; done reads in the accent; the rest are plain marks. */
export const MARK_PILL: Record<Mark, string> = {
  open: 'bg-content/10 text-content',
  done: 'bg-accent/15 text-accent-soft',
  canceled: 'bg-content/5 text-muted',
  hidden: 'bg-content/5 text-muted',
  missing: 'bg-content/5 text-muted',
};
