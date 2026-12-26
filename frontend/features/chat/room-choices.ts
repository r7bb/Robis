import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/** What the chat panel can do for a room from its menu; null where it cannot. */
export type RoomActs = {
  open: () => void;
  markRead: (() => void) | null;
  mute: ((on: boolean) => void) | null;
  /** Settles once the link is on the clipboard, or could not be put there. */
  copyLink: (() => Promise<unknown>) | null;
  /** Pin it to the top of the rail, or unpin it; never for #general, always at the top. */
  pin?: ((on: boolean) => void) | null;
};

export type RoomChoice = { label: string; run: () => unknown; done?: string; failed?: string };

/**
 * A chat room's menu on a right click in the room list: open it (unless
 * you are in it), mark it read (when messages wait there), mute or unmute
 * it, pin or unpin it, and copy its link; in the language asked for.
 */
export function roomChoices(
  room: { waiting: number; muted: boolean; here: boolean; pinned?: boolean },
  acts: RoomActs,
  locale: Locale = 'en',
): RoomChoice[] {
  const { markRead, mute, copyLink, pin } = acts;
  const say = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  return [
    ...(room.here ? [] : [{ label: say('chat.room.open'), run: acts.open }]),
    ...(markRead && room.waiting > 0 ? [{ label: say('chat.room.markRead'), run: markRead }] : []),
    ...(mute
      ? [
          {
            label: say(room.muted ? 'chat.room.unmute' : 'chat.room.mute'),
            run: () => mute(!room.muted),
          },
        ]
      : []),
    ...(pin
      ? [
          {
            label: say(room.pinned ? 'chat.room.unpin' : 'chat.room.pin'),
            run: () => pin(!room.pinned),
          },
        ]
      : []),
    ...(copyLink
      ? [
          {
            label: say('chat.copyLink'),
            run: copyLink,
            done: say('chat.linkCopied'),
            failed: say('chat.couldNotCopy'),
          },
        ]
      : []),
  ];
}
