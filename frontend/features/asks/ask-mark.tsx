'use client';

import { CheckCircleIcon, QuestionIcon } from '@phosphor-icons/react';
import { localToday } from '../../lib/due-date.ts';
import type { ChatMessage } from '../chat/types.ts';
import { askDueWords, askMarkAction, askMarkWords } from './ask-model.ts';
import { useCloseAsk } from './use-asks.ts';

type Ask = NonNullable<ChatMessage['ask']>;

const PILL =
  'inline-flex min-w-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[0.6875rem] font-medium leading-4';

/** How loudly a mark reads: yours to answer, late, waiting on someone else, or done. */
function toneOf(ask: Ask, myId: string | null, today: string): string {
  if (ask.state !== 'open') return 'border-line text-faint';
  if (ask.dueOn && askDueWords(ask.dueOn, today).late) {
    return 'border-rose-400/40 bg-rose-400/10 text-rose-300';
  }
  if (ask.askedOfId === myId) return 'border-accent/40 bg-accent/10 text-accent-soft';
  return 'border-line bg-surface text-muted';
}

/**
 * The small mark under an asked message, for everyone in the room: "Asked
 * of Mia, due Fri" while it waits, "Answered by Mia" once closed. Beside
 * it, what the reader may do: the one asked marks it answered, the asker
 * resolves it, either opens it again. That button is one of the message's
 * actions too, so its menu (a right click, a long press) offers it.
 */
export function AskMark({
  workspaceId,
  ask,
  myId,
}: {
  workspaceId: string;
  ask: Ask;
  myId: string | null;
}) {
  const close = useCloseAsk();
  const today = localToday();
  const action = askMarkAction(ask, myId);
  const open = ask.state === 'open';
  const Icon = open ? QuestionIcon : CheckCircleIcon;
  const names = ask.askedByName
    ? `${ask.askedByName} asked ${ask.askedOfName}`
    : `Asked of ${ask.askedOfName}`;

  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
      <span className={`${PILL} ${toneOf(ask, myId, today)}`} title={names}>
        <Icon aria-hidden="true" weight={open ? 'bold' : 'regular'} className="h-3 w-3 shrink-0" />
        <span className="truncate">{askMarkWords(ask, myId, today)}</span>
      </span>
      {action ? (
        <span data-message-actions className="contents">
          <button
            type="button"
            disabled={close.isPending}
            onClick={() =>
              close.mutate({
                workspaceId,
                askId: ask.id,
                channelId: ask.channelId,
                resolved: action.resolved,
              })
            }
            // A finger's height on a phone without making the row taller.
            className="-my-3 inline-flex min-h-11 items-center rounded-full px-2 text-[0.6875rem] font-medium text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 sm:my-0 sm:min-h-0 sm:py-0.5"
          >
            {action.label}
          </button>
        </span>
      ) : null}
      {close.isError ? (
        <span role="alert" className="text-[0.6875rem] text-danger-soft">
          {(close.error as Error).message}
        </span>
      ) : null}
    </div>
  );
}
