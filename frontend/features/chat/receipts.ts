import type { InfiniteData } from '@tanstack/react-query';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import type { ChatMessage } from './types.ts';

/**
 * Read receipts and the ticks on your own messages, as WhatsApp and
 * iMessage have them, without React so they are tested alone.
 *
 * One tick while a message is on its way, two once the server has it, and
 * two in the accent once someone has read past it. Who has read it is said
 * only under your newest message (iMessage's "Read"), so the column is not
 * a wall of receipts.
 */

/** How far one other member has read the room (`channels.readers`). */
export type RoomReader = { userId: string; lastReadAt: string };

export type Delivery = 'sending' | 'delivered' | 'read';

/** The members who have read up to a message sent at `sentAt`, newest reader first as given. */
export function readersOf(sentAt: string, readers: readonly RoomReader[]): RoomReader[] {
  const sent = Date.parse(sentAt);
  return readers.filter((reader) => Date.parse(reader.lastReadAt) >= sent);
}

/** A sent message's ticks: read once anyone has read past it, delivered until then. */
export function deliveryOf(sentAt: string, readers: readonly RoomReader[]): Delivery {
  return readersOf(sentAt, readers).length > 0 ? 'read' : 'delivered';
}

/** The newest message you wrote, a picture included; null when you wrote none here. */
export function newestOwnId(
  messages: readonly Pick<ChatMessage, 'id' | 'authorId'>[],
  me: string | null,
): string | null {
  if (!me) return null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.authorId === me) return messages[i]!.id;
  }
  return null;
}

/** "Read by Sam", "Read by Sam and Alex", "Read by 4"; in the language asked for. */
export function readByLine(names: readonly string[], locale: Locale = 'en'): string {
  if (names.length === 1) return translate(locale, 'chat.readBy', { names: names[0] ?? '' });
  if (names.length === 2) {
    return translate(locale, 'chat.readByTwo', { first: names[0] ?? '', second: names[1] ?? '' });
  }
  return translate(locale, 'chat.readByCount', { count: names.length });
}

/**
 * A room's or a conversation's pages with the message the server just
 * confirmed in them, newest first as the first page holds them. Already there (the live event was
 * quicker), they are given back unchanged, so it never shows twice.
 */
export function withSentMessage<
  Message extends { id: string },
  Page extends { messages: Message[] },
>(data: InfiniteData<Page> | undefined, message: Message): InfiniteData<Page> | undefined {
  if (!data) return data;
  const listed = data.pages.some((page) => page.messages.some((m) => m.id === message.id));
  if (listed) return data;
  const [first, ...rest] = data.pages;
  if (!first) return data;
  return { ...data, pages: [{ ...first, messages: [message, ...first.messages] }, ...rest] };
}
