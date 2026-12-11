/**
 * Suggesting who to mention while writing on the feed: which @word the
 * caret is in, the members it could mean, and the text with the chosen
 * handle put in. Plain text work, so it is tested without a browser.
 */

/** An @word being written: where its @ is, and what follows it so far. */
export type Handle = { start: number; query: string };

/** Members suggested at once, at most: enough to choose from at a glance. */
const SHOWN = 5;

/**
 * The @word ending at the caret, if the caret is in one: at the start or
 * after a space, a bracket or a line break, so an address like
 * me@robis.test is never taken for a mention.
 */
export function activeHandle(text: string, caret: number): Handle | null {
  const before = text.slice(0, caret);
  const match = /(^|[\s([{])@([a-z0-9._-]*)$/i.exec(before);
  if (!match) return null;
  return { start: caret - match[2]!.length - 1, query: match[2]! };
}

type Mentionable = { userId: string; username: string; name: string; title?: string | null };

/** Whether any word of `text` starts with what was typed. */
function wordStarts(text: string, wanted: string): boolean {
  return text
    .toLowerCase()
    .split(/\s+/)
    .some((part) => part.startsWith(wanted));
}

/**
 * The members an @word could mean, by username or any part of their name,
 * then by what they do here ("@design" offers the design lead), those whose
 * name fits first; never you.
 */
export function matchingMembers<T extends Mentionable>(
  members: readonly T[],
  query: string,
  me: string | null,
): T[] {
  const wanted = query.toLowerCase();
  const others = members.filter((member) => member.userId !== me);
  const byName = others.filter(
    (member) => member.username.toLowerCase().startsWith(wanted) || wordStarts(member.name, wanted),
  );
  const byTitle = others.filter(
    (member) => !byName.includes(member) && !!member.title && wordStarts(member.title, wanted),
  );
  return [...byName, ...byTitle].slice(0, SHOWN);
}

/** The text with the @word replaced by `@username` and a space, and where the caret goes. */
export function insertHandle(
  text: string,
  handle: Handle,
  username: string,
): { text: string; caret: number } {
  const end = handle.start + 1 + handle.query.length;
  const rest = text.slice(end);
  const spaced = /^\s/.test(rest);
  const inserted = `@${username}${spaced ? '' : ' '}`;
  return {
    text: text.slice(0, handle.start) + inserted + rest,
    caret: handle.start + inserted.length + (spaced ? 1 : 0),
  };
}
