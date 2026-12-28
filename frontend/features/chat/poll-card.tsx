'use client';

import {
  ChartBarHorizontalIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  CircleIcon,
  SquareIcon,
} from '@phosphor-icons/react';
import { isRoomPollClosed, sharePercent, togglePick } from '@robis/shared';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { Avatar } from '../../components/ui/avatar.tsx';
import { ApiError, type Member } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { formatExact, formatUntil } from '../../lib/time.ts';
import { usePeople } from '../../lib/use-people.ts';
import { MessageBody } from './message-body.tsx';
import { POLL_FACES_SHOWN, pollCountLine, type RoomPoll, whoChose } from './poll-model.ts';
import { useClosePoll, useVote } from './use-room-polls.ts';

/**
 * A poll in a room's transcript, inside its message bubble: the question,
 * then each answer as a button with a bar for its share of the people who
 * voted, how many chose it and the faces of the first few. Pressing an
 * answer votes for it (pressing it again takes the vote back, and where
 * more than one may be picked each answer is pressed on its own). Whoever
 * started it, or a moderator, may close it early; once closed, the answers stay as they are.
 */

/** setTimeout's longest wait; a closing time further off is waited for in steps. */
const LONGEST_WAIT_MS = 2_147_483_647;

/** Whether the closing time has passed, said again the moment it does. */
function useClosedByTime(closesAt: string | null): boolean {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!closesAt) return;
    const wait = new Date(closesAt).getTime() - now;
    if (wait <= 0) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(wait + 50, LONGEST_WAIT_MS));
    return () => clearTimeout(timer);
  }, [closesAt, now]);
  return closesAt !== null && isRoomPollClosed({ closedAt: null, closesAt }, new Date(now));
}

/** What went wrong with a vote or a close, for a person to read. */
function failureOf(error: unknown, offline: string): string | null {
  if (!error) return null;
  if (error instanceof ApiError) return error.message;
  return offline;
}

const ACTION =
  'rounded text-[0.6875rem] text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

export function PollCard({
  workspaceId,
  channelId,
  messageId,
  question,
  poll,
  canClose,
}: {
  workspaceId: string;
  channelId: string;
  messageId: string;
  question: string;
  poll: RoomPoll;
  /** You started it, or may take down any message: it may be closed early. */
  canClose: boolean;
}) {
  const { t, locale } = useT();
  const { people } = usePeople(workspaceId);
  const closedByTime = useClosedByTime(poll.closesAt);
  const closed = poll.closed || closedByTime;
  const vote = useVote(workspaceId, channelId);
  const close = useClosePoll(workspaceId, channelId);
  const questionId = useId();
  // Where the focus goes once Close poll has gone with the poll's closing.
  const questionText = useRef<HTMLParagraphElement>(null);
  const busy = vote.isPending || close.isPending;
  const picks = poll.options.filter((option) => option.mine).map((option) => option.id);
  const nameOf = (userId: string) => people.get(userId)?.name ?? t('chat.preview.someone');
  const failure = failureOf(vote.error ?? close.error, t('poll.voteFailed'));

  return (
    <fieldset
      aria-labelledby={questionId}
      data-poll
      className="m-0 w-[min(18rem,68vw)] min-w-0 max-w-full border-0 p-0 sm:w-80"
    >
      <p className="mb-0.5 flex items-center gap-1 text-[0.6875rem] font-medium text-muted">
        <ChartBarHorizontalIcon size={13} aria-hidden="true" />
        {poll.multiple ? t('poll.pickAny') : t('poll.pickOne')}
      </p>
      <p
        id={questionId}
        ref={questionText}
        tabIndex={-1}
        className="whitespace-pre-wrap break-words text-sm font-semibold text-content focus:outline-none"
      >
        <MessageBody workspaceId={workspaceId} body={question} blocks={false} />
      </p>
      <ul className="mt-2 space-y-1.5">
        {poll.options.map((option) => (
          <li key={option.id}>
            <PollAnswer
              option={option}
              voters={poll.voters}
              multiple={poll.multiple}
              inactive={closed || busy}
              people={people}
              nameOf={nameOf}
              onPress={() =>
                vote.mutate({ messageId, optionIds: togglePick(picks, option.id, poll.multiple) })
              }
            />
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-faint">
        {/* Said again as votes arrive, politely. */}
        <span role="status">{pollCountLine(poll.voters, closed, locale)}</span>
        {poll.closesAt && !closed ? (
          <span title={formatExact(poll.closesAt)}>
            {t('poll.closesWhen', { when: formatUntil(poll.closesAt) })}
          </span>
        ) : null}
        {canClose && !closed ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              close.mutate(messageId, { onSuccess: () => questionText.current?.focus() })
            }
            className={`ml-auto ${ACTION}`}
          >
            {t('poll.closePoll')}
          </button>
        ) : null}
      </div>
      {failure ? (
        <p role="alert" className="mt-1 text-[0.6875rem] text-danger-soft">
          {failure}
        </p>
      ) : null}
    </fieldset>
  );
}

/** One answer: a button showing its share, its count and who chose it, pressed if you did. */
function PollAnswer({
  option,
  voters,
  multiple,
  inactive,
  people,
  nameOf,
  onPress,
}: {
  option: RoomPoll['options'][number];
  voters: number;
  multiple: boolean;
  /**
   * Closed, or a vote on its way: pressing does nothing. Still focusable
   * (aria-disabled, not disabled), so the focus stays put while a vote goes
   * and a closed poll's answers can still be read one by one.
   */
  inactive: boolean;
  people: ReadonlyMap<string, Member>;
  nameOf: (userId: string) => string;
  onPress: () => void;
}) {
  const { t, plural, locale } = useT();
  const share = voters === 0 ? 0 : option.votes / voters;
  const who = whoChose(option.voterIds, option.votes, nameOf, locale);
  const Mark = multiple
    ? option.mine
      ? CheckSquareIcon
      : SquareIcon
    : option.mine
      ? CheckCircleIcon
      : CircleIcon;
  return (
    <button
      type="button"
      aria-pressed={option.mine}
      aria-disabled={inactive}
      onClick={() => {
        if (!inactive) onPress();
      }}
      title={who || undefined}
      className={`relative flex min-h-9 w-full items-center gap-2 overflow-hidden rounded-lg border px-2.5 py-1.5 text-left text-sm text-content transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
        option.mine ? 'border-accent-soft/70' : 'border-line'
      } ${inactive ? 'cursor-default' : 'hover:border-accent-soft/50 hover:bg-content/5'}`}
    >
      {/* The bar grows into place (globals.css .poll-bar), still for anyone who asked for less motion. */}
      <span
        aria-hidden="true"
        style={{ '--share': share } as CSSProperties}
        className={`poll-bar absolute inset-y-0 left-0 w-full ${option.mine ? 'bg-accent/25' : 'bg-content/[0.07]'}`}
      />
      <Mark
        size={16}
        weight={option.mine ? 'fill' : 'regular'}
        aria-hidden="true"
        className={`relative shrink-0 ${option.mine ? 'text-accent-soft' : 'text-faint'}`}
      />
      <span className="relative min-w-0 flex-1 break-words">{option.label}</span>
      {option.votes > 0 ? (
        <span aria-hidden="true" className="relative flex shrink-0 -space-x-1.5">
          {option.voterIds.slice(0, POLL_FACES_SHOWN).map((userId) => (
            <Avatar
              key={userId}
              name={nameOf(userId)}
              seed={userId}
              avatar={people.get(userId)?.avatar ?? null}
              size="sm"
              className="ring-2 ring-raised"
            />
          ))}
        </span>
      ) : null}
      <span className="relative shrink-0 font-mono text-xs tabular-nums text-muted">
        {sharePercent(share)}%
        <span className="sr-only">
          , {plural('poll.votes', option.votes)}
          {who ? `, ${t('poll.chosenBy', { who })}` : ''}
        </span>
      </span>
    </button>
  );
}
