'use client';

import { useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MeetingAnswer } from '../meetings/types.ts';
import { useRespondToMeeting } from '../meetings/use-meetings.ts';
import { joinLinkOf, peekPlace, repeatLine } from './peek-model.ts';
import { dayLabel, wallToday } from './week-model.ts';
import { type Occurrence, time, toneOf } from './week-parts.tsx';

const ANSWERS = [
  { value: 'yes', label: 'calendar.peekYes' },
  { value: 'maybe', label: 'calendar.peekMaybe' },
  { value: 'no', label: 'calendar.peekNo' },
] as const satisfies readonly { value: MeetingAnswer; label: string }[];

/** Roughly how big the card is, until it has been drawn and can be measured. */
const CARD_GUESS = { width: 288, height: 220 };

/**
 * A meeting's card, opened from its block in the week: when, how it
 * repeats, and your answer, given here with one press. Escape or a press
 * elsewhere closes it, and focus goes back to the block.
 */
export function MeetingPeek({
  workspaceId,
  meeting,
  anchor,
  zone,
  onClose,
}: {
  workspaceId: string;
  meeting: Occurrence;
  /** The block that opened it, on screen. */
  anchor: HTMLElement;
  zone: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const respond = useRespondToMeeting(workspaceId);
  const card = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState(() =>
    peekPlace(
      anchor.getBoundingClientRect(),
      { width: window.innerWidth, height: window.innerHeight },
      CARD_GUESS,
    ),
  );

  useLayoutEffect(() => {
    const box = card.current?.getBoundingClientRect();
    if (!box) return;
    setPlace(
      peekPlace(
        anchor.getBoundingClientRect(),
        { width: window.innerWidth, height: window.innerHeight },
        { width: box.width, height: box.height },
      ),
    );
    card.current?.focus();
  }, [anchor]);

  useEffect(() => {
    const leave = () => {
      onClose();
      anchor.focus();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      leave();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (card.current?.contains(target) || anchor.contains(target)) return;
      onClose();
    };
    // The card is placed once, beside its block: when the grid or page
    // scrolls it would part from the block, so it closes instead.
    const onScroll = (event: Event) => {
      if (card.current?.contains(event.target as Node)) return;
      onClose();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('scroll', onScroll, true);
    };
  }, [anchor, onClose]);

  const start = new Date(meeting.startsAt);
  const ends = new Date(start.getTime() + meeting.durationMinutes * 60_000);
  const repeat = repeatLine(meeting.week, meeting.repeatCount);
  // The card is open for moments, so the time it opened is time enough.
  const joinLink = joinLinkOf(meeting, new Date());
  // The answer just given stands while it is sent and after; a failed one
  // falls back to what was saved.
  const answer =
    (respond.isPending || respond.isSuccess) && respond.variables
      ? respond.variables.response
      : meeting.myResponse;

  return (
    <div
      ref={card}
      role="dialog"
      aria-label={meeting.title}
      tabIndex={-1}
      className="pop-in fixed z-50 w-72 rounded-xl border border-line bg-raised p-4 text-sm text-content shadow-dialog focus-visible:outline-none"
      style={{ left: place.left, top: place.top }}
    >
      <div className="flex items-start gap-2">
        <span
          aria-hidden="true"
          className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${toneOf(meeting).dot}`}
        />
        <h3 className="min-w-0 flex-1 font-semibold leading-snug">{meeting.title}</h3>
      </div>
      <p className="mt-2 tabular-nums text-muted">
        {dayLabel(wallToday(start, zone))},{' '}
        {t('calendar.span', { start: time.format(start), end: time.format(ends) })}
      </p>
      {repeat ? (
        <p className="mt-0.5 text-xs text-faint">
          {t('calendar.repeat', { at: repeat.at, count: repeat.count })}
        </p>
      ) : null}
      {joinLink ? (
        <a
          href={joinLink}
          target="_blank"
          rel="noopener noreferrer"
          title={t('calendar.peekJoinTip')}
          className="mt-3 inline-flex h-8 items-center rounded-lg bg-accent px-3 text-xs font-semibold text-accent-contrast shadow-card transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98]"
        >
          {t('calendar.peekJoin')}
        </a>
      ) : null}

      <div className="mt-4">
        {answer === null ? (
          <p className="text-xs text-faint">{t('calendar.peekNotInvited')}</p>
        ) : (
          <fieldset>
            <legend className="mb-1.5 text-xs text-muted">
              {t(answer === 'pending' ? 'calendar.peekGoing' : 'calendar.peekAnswer')}
            </legend>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-line/70 bg-surface p-0.5">
              {ANSWERS.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  aria-pressed={answer === choice.value}
                  disabled={respond.isPending}
                  onClick={() =>
                    respond.mutate(
                      { meetingId: meeting.meetingId, response: choice.value },
                      {
                        onSuccess: () =>
                          queryClient.invalidateQueries({
                            queryKey: ['calendar-week', workspaceId],
                          }),
                      },
                    )
                  }
                  className={`h-8 rounded-md text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98] disabled:opacity-60 ${
                    answer === choice.value
                      ? 'bg-accent text-accent-contrast shadow-card'
                      : 'text-muted hover:bg-raised hover:text-content'
                  }`}
                >
                  {t(choice.label)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {respond.isError ? (
          <p role="alert" className="mt-2 text-xs text-danger-soft">
            {t('calendar.peekUnsaved')}
          </p>
        ) : null}
      </div>

      <Link
        href={`/workspaces/${workspaceId}/meetings#meeting-${meeting.meetingId}`}
        className="mt-4 inline-block text-xs text-accent-soft underline-offset-2 hover:underline"
      >
        {t('calendar.peekMore')}
      </Link>
    </div>
  );
}
