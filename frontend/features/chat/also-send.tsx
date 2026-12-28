'use client';

import { MegaphoneSimpleIcon, XIcon } from '@phosphor-icons/react';
import { BROADCAST_ROOMS_MAX } from '@robis/shared/limits';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  ALSO_TO_MAX,
  type AlsoSendPicks,
  alsoSendState,
  findRooms,
  otherRooms,
  roomList,
  togglePick,
} from './also-send.ts';
import type { ChannelSummary } from './types.ts';
import { useBroadcastMessage, useChannels } from './use-chat.ts';

/** How long "Sent to …" stays under the room once a message reached several. */
const SENT_NOTE_MS = 6000;
/** From this many rooms on offer, a box to find one by name. */
const FIND_FROM = 7;

const ICON =
  'inline-flex size-7 items-center justify-center rounded-md transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * Also send to, for a room's message box: the button beside the box that
 * picks other rooms, the line above it naming them, and where the next
 * message goes. Picks are for the next message, then let go.
 */
export function useAlsoSend({
  workspaceId,
  here,
  replying,
  pollOpen,
  disabled,
}: {
  workspaceId: string;
  here: string | null;
  replying: boolean;
  pollOpen: boolean;
  disabled: boolean;
}) {
  const [picks, setPicks] = useState<AlsoSendPicks>({ from: null, picked: [] });
  const { t, locale } = useT();
  const broadcast = useBroadcastMessage(workspaceId);
  const rooms = useChannels(workspaceId).data?.channels ?? [];
  // What the last message sent to several rooms reached, said once.
  const [sent, setSent] = useState<{ from: string | null; line: string } | null>(null);
  const sentTo = sent && sent.from === here ? sent.line : null;
  // Said for a moment, as Undo after a message is offered, then gone.
  useEffect(() => {
    if (!sent) return;
    const timer = window.setTimeout(() => setSent(null), SENT_NOTE_MS);
    return () => window.clearTimeout(timer);
  }, [sent]);
  const state = alsoSendState(picks, { here: here ?? '', rooms, replying, pollOpen }, locale);
  const offer = otherRooms(rooms, here ?? '');

  // Counted from the rooms still there, so one deleted meanwhile frees its place.
  const pickedIds = state.picked.map((room) => room.id);
  const toggle = (id: string) => {
    setSent(null);
    setPicks({ from: here, picked: togglePick(pickedIds, id) });
  };
  const names = [
    rooms.find((room) => room.id === here)?.name ?? '',
    ...state.picked.map((room) => room.name),
  ];
  /**
   * The same words to this room and every room picked, all or none. Once
   * sent the picks are let go and where it went is said; `here` hears this
   * room's copy, and `refused` hears a refusal, to put the words back.
   */
  const send = (body: string, after: { here: (messageId: string) => void; refused: () => void }) =>
    broadcast.mutate(
      { body, channelIds: state.channelIds },
      {
        onSuccess: (answer) => {
          setPicks({ from: here, picked: [] });
          setSent({
            from: here,
            line: t('chat.also.sentTo', { rooms: roomList(names, 'and', locale) }),
          });
          const mine = answer.messages.find((message) => message.channelId === here);
          if (mine) after.here(mine.id);
        },
        onError: after.refused,
      },
    );

  const button =
    here && state.offered && offer.length > 0 ? (
      <AlsoSendButton rooms={offer} picked={pickedIds} onToggle={toggle} disabled={disabled} />
    ) : null;
  const bar = (
    <AlsoToBar
      picked={state.offered ? state.picked : []}
      note={state.note}
      sentTo={sentTo}
      onRemove={toggle}
    />
  );
  const several = state.channelIds.length > 1;
  return {
    /** More than this room: the next message goes to every room picked. */
    several,
    /** Send later keeps words for this room alone, so it is put away while others are picked. */
    unlessSeveral: <T,>(schedule: T): T | undefined => (several ? undefined : schedule),
    send,
    /** The words on their way to several rooms, shown as your bubble meanwhile. */
    sending: broadcast.isPending ? (broadcast.variables?.body ?? null) : null,
    pending: broadcast.isPending,
    error: broadcast.error,
    reset: broadcast.reset,
    button,
    bar,
  };
}

/** The rooms picked, above the box, each with a way to take it off; and what was last reached. */
function AlsoToBar({
  picked,
  note,
  sentTo,
  onRemove,
}: {
  picked: readonly ChannelSummary[];
  note: string | null;
  sentTo: string | null;
  onRemove: (id: string) => void;
}): ReactNode {
  const { t } = useT();
  return (
    <>
      {picked.length > 0 ? (
        <div data-also-to className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span>{t('chat.also.to')}</span>
          {picked.map((room) => (
            <span
              key={room.id}
              className="inline-flex items-center gap-0.5 rounded-md border border-line bg-surface py-0.5 pl-2 pr-0.5 text-content"
            >
              #{room.name}
              <button
                type="button"
                onClick={() => onRemove(room.id)}
                aria-label={t('chat.also.notTo', { name: room.name })}
                title={t('chat.also.notTo', { name: room.name })}
                className="inline-flex size-5 items-center justify-center rounded text-faint transition-colors [@media(pointer:coarse)]:size-7 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <XIcon size={12} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
      {note ? <p className="mb-2 text-xs text-faint">{note}</p> : null}
      {/* Always there, so what was reached is announced when it changes. */}
      <p role="status" className={sentTo && picked.length === 0 ? 'mb-2 text-xs text-faint' : ''}>
        {picked.length === 0 ? sentTo : null}
      </p>
    </>
  );
}

/**
 * The button beside the box and its list of rooms to tick, opening upwards
 * over the box from the left of its row of tools. Focus goes to the list
 * on opening; Escape, or a press outside, closes it and focus comes back
 * to the button.
 */
function AlsoSendButton({
  rooms,
  picked,
  onToggle,
  disabled,
}: {
  rooms: readonly ChannelSummary[];
  picked: readonly string[];
  onToggle: (id: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const toggleButton = useRef<HTMLButtonElement>(null);
  const { t } = useT();

  useEffect(() => {
    if (!open) return;
    wrap.current?.querySelector<HTMLElement>('[data-also-send-panel] input')?.focus();
    const onPress = (event: PointerEvent) => {
      if (!wrap.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, [open]);

  const close = () => {
    setOpen(false);
    setQuery('');
    toggleButton.current?.focus();
  };
  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  const full = picked.length >= ALSO_TO_MAX;
  const shown = findRooms(rooms, query);
  return (
    // Not positioned itself: its list opens from the left of the row of tools.
    <div ref={wrap}>
      <button
        ref={toggleButton}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={t('chat.also.button')}
        onClick={() => (open ? close() : setOpen(true))}
        className={`${ICON} ${picked.length > 0 ? 'text-accent-soft' : 'text-faint'}`}
      >
        <MegaphoneSimpleIcon size={16} aria-hidden="true" />
        <span className="sr-only">{t('chat.also.title')}</span>
      </button>
      {open ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: Escape from any field inside closes it.
        <div
          id={panelId}
          data-also-send-panel
          onKeyDown={closeOnEscape}
          className="absolute bottom-full left-0 z-30 mb-2 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-raised p-1.5 shadow-xl"
        >
          <fieldset className="m-0 min-w-0 border-0 p-0">
            <legend className="px-2.5 pb-1 pt-0.5 text-xs font-medium text-muted">
              {t('chat.also.title')}
            </legend>
            {rooms.length >= FIND_FROM ? (
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                name="also-send-find"
                autoComplete="off"
                aria-label={t('chat.findRoom')}
                placeholder={t('chat.findRoomMore')}
                className="mb-1 w-full rounded-md border border-line bg-surface px-2.5 py-1 text-sm text-content placeholder:text-faint focus:border-accent-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-accent-soft"
              />
            ) : null}
            {shown.length === 0 ? (
              <p className="px-2.5 py-1.5 text-sm text-muted">{t('chat.also.noRoom')}</p>
            ) : (
              <ul className="max-h-60 overflow-y-auto overscroll-contain">
                {shown.map((room) => {
                  const checked = picked.includes(room.id);
                  return (
                    <li key={room.id}>
                      <label
                        className={`flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm transition-colors hover:bg-surface has-[:focus-visible]:bg-surface ${
                          !checked && full ? 'cursor-not-allowed opacity-50' : 'text-content'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!checked && full}
                          onChange={() => onToggle(room.id)}
                          className="accent-accent"
                        />
                        <span className="truncate">
                          <span className="text-faint">#</span>
                          {room.name}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </fieldset>
          <p className="mt-1 border-t border-line px-2.5 pt-1.5 text-[0.6875rem] leading-snug text-faint">
            {t('chat.also.note', { max: BROADCAST_ROOMS_MAX })}
          </p>
        </div>
      ) : null}
    </div>
  );
}
