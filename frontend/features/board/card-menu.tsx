'use client';

import type { IssuePriority, IssueStatus } from '@robis/shared';
import { useId, useRef } from 'react';
import { priorityLabel, statusDot, statusLabel } from '../../components/ui/badges.tsx';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { useSwipeAway } from '../../lib/use-swipe-away.ts';
import { moveChoices, priorityChoices } from './held-card.ts';

type HeldIssue = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  priority: IssuePriority;
  assigneeId: string | null;
  pending?: boolean;
};

type MenuProps = {
  columns: readonly IssueStatus[];
  /** Move the card to another column. */
  onMove: (id: string, status: IssueStatus) => void;
  /** Give the card another priority. */
  onPriority: (id: string, priority: IssuePriority) => void;
  /** Take the card for yourself, or give it back if yours; null until it is known who you are. */
  onTake: ((card: { id: string; assigneeId: string | null }) => void) | null;
  /** The reader, to say whether the card is theirs. */
  me: string | null;
  /** Peek at the card, once the menu has gone. */
  onOpen: (id: string) => void;
  /**
   * Ask to delete the card, once the menu has gone (the same confirmation
   * as ever); null for someone who may not. On a phone this is the card's
   * only Delete, kept off the card itself where a thumb could slip on it.
   */
  onDelete: ((id: string) => void) | null;
  onClose: () => void;
};

const ROW =
  'flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm transition-colors active:bg-surface hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft';
const FOOT =
  'min-h-11 flex-1 rounded-lg border border-line text-sm transition-colors active:bg-surface hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * The menu of a board card held still on a phone and let go (held-card.ts):
 * it rises from the bottom, in reach of the thumb that held the card, with
 * the board's columns to move it to in one tap, its priority, taking it
 * (or giving it back), the card to open, and Delete, set apart below.
 * Swiped down, tapped above, Cancel or Escape put it away.
 * Shown while `issue` is set.
 */
export function HeldCardMenu({ issue, ...props }: MenuProps & { issue: HeldIssue | undefined }) {
  return issue ? <CardMenu issue={issue} {...props} /> : null;
}

function CardMenu({
  issue,
  columns,
  onMove,
  onPriority,
  onTake,
  me,
  onOpen,
  onDelete,
  onClose,
}: MenuProps & { issue: HeldIssue }) {
  // What to do once it has gone: opening the card waits for the menu to leave.
  const then = useRef<(() => void) | null>(null);
  const { ref, leave, dialogProps } = useModalDialog(() => {
    onClose();
    then.current?.();
  });
  // Its handle is a promise: a finger swipes it back down out of the way.
  useSwipeAway(ref, leave, 'open', 'bottom');
  const titleId = useId();
  const { t, locale } = useT();

  function moveTo(status: IssueStatus, here: boolean) {
    if (!here) onMove(issue.id, status);
    leave();
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a tap on the dimmed page above it (the dialog itself, not its contents) puts it away; from the keyboard, Escape and Cancel do
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      className="action-sheet m-0 mx-auto mt-auto max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-b-0 border-line bg-raised p-0 pb-[env(safe-area-inset-bottom)] text-content shadow-2xl backdrop:bg-black/45"
    >
      <div aria-hidden="true" className="mx-auto mt-2.5 h-1 w-9 rounded-full bg-line" />
      <h2 id={titleId} className="line-clamp-2 px-5 pt-3 text-sm font-medium">
        <span className="mr-1.5 font-mono text-xs font-normal text-faint">{issue.key}</span>
        {issue.title}
      </h2>
      <p className="px-5 pb-1 pt-4 text-xs font-semibold text-faint">{t('card.moveTo')}</p>
      <ul className="px-2 pb-2">
        {moveChoices(columns, issue.status).map(({ status, here }) => (
          <li key={status}>
            <button
              type="button"
              aria-current={here || undefined}
              onClick={() => moveTo(status, here)}
              className={ROW}
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${statusDot(status)}`} />
              <span className="flex-1">{statusLabel(status, locale)}</span>
              {here ? <span className="text-xs text-faint">{t('card.hereNow')}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <PriorityRow
        current={issue.priority}
        onPick={(priority) => {
          if (priority !== issue.priority) onPriority(issue.id, priority);
          leave();
        }}
      />
      {onDelete ? (
        <div className="border-t border-line px-2 py-2">
          <button
            type="button"
            data-card-delete=""
            onClick={() => {
              then.current = () => onDelete(issue.id);
              leave();
            }}
            className={`${ROW} text-danger-soft`}
          >
            {t('card.delete')}
          </button>
        </div>
      ) : null}
      <div className="flex gap-2 border-t border-line px-4 py-3">
        {/* Yours in one tap, as I does from the keyboard; given back the same way. */}
        {onTake && !issue.pending ? (
          <button
            type="button"
            onClick={() => {
              onTake(issue);
              leave();
            }}
            className={FOOT}
          >
            {t(issue.assigneeId === me ? 'card.giveBack' : 'card.takeIt')}
          </button>
        ) : null}
        {/* Made offline, it has nothing to open until it syncs. */}
        {issue.pending ? null : (
          <button
            type="button"
            onClick={() => {
              then.current = () => onOpen(issue.id);
              leave();
            }}
            className={FOOT}
          >
            {t('card.open')}
          </button>
        )}
        <button type="button" onClick={leave} className={`${FOOT} text-muted`}>
          {t('card.cancel')}
        </button>
      </div>
    </dialog>
  );
}

/** The card's priority in one tap, most urgent first, its own marked. */
function PriorityRow({
  current,
  onPick,
}: {
  current: IssuePriority;
  onPick: (priority: IssuePriority) => void;
}) {
  const { t, locale } = useT();
  return (
    <>
      <p className="px-5 pb-1 pt-2 text-xs font-semibold text-faint">{t('card.priority')}</p>
      <div className="flex gap-1 px-3 pb-3">
        {priorityChoices(current).map(({ priority, here }) => (
          <button
            key={priority}
            type="button"
            aria-pressed={here}
            onClick={() => onPick(priority)}
            className={`min-h-11 flex-1 rounded-lg border text-xs capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              here
                ? 'border-accent-soft bg-accent/15 text-content'
                : 'border-line text-muted active:bg-surface hover:bg-surface'
            }`}
          >
            {priorityLabel(priority, locale)}
          </button>
        ))}
      </div>
    </>
  );
}
