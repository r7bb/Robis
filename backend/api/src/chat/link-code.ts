import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import {
  CHAT_HANDLE_MAX,
  CHAT_LINK_CODE_ALPHABET,
  CHAT_LINK_CODE_LENGTH,
  isChatLinkCode,
  normaliseChatLinkCode,
} from '@robis/shared';

/**
 * The short code `/robis link` shows beside its link (`chat-bridge.ts`).
 * The link alone is not enough to confirm: whoever opens it must also type
 * the code, which only the person who asked can see in Slack or Discord.
 * So a link passed on to someone else, with a "just click this", does not
 * bind the sender's chat account to them. Only a hash of the link and code
 * together is kept, so neither a copy of the database nor the code alone
 * confirms anything.
 */

/** A fresh code: six characters, each drawn evenly from the unambiguous alphabet. */
export function makeLinkCode(): string {
  let code = '';
  for (let i = 0; i < CHAT_LINK_CODE_LENGTH; i++) {
    code += CHAT_LINK_CODE_ALPHABET[randomInt(CHAT_LINK_CODE_ALPHABET.length)];
  }
  return code;
}

/** What is kept for a link's code: a hash over the link and the code together. */
export function linkCodeHash(token: string, code: string): string {
  return createHash('sha256')
    .update(`${token}\n${normaliseChatLinkCode(code)}`)
    .digest('base64url');
}

/** Whether a typed code is the one shown with this link, compared in constant time. */
export function linkCodeMatches(token: string, typed: string, storedHash: string): boolean {
  const code = normaliseChatLinkCode(typed);
  // A code of the wrong shape is still hashed and compared, so it costs the same.
  const given = Buffer.from(linkCodeHash(token, isChatLinkCode(code) ? code : `!${code}`));
  const expected = Buffer.from(storedHash);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * A Slack or Discord name as it can be kept and shown: control and
 * formatting characters dropped, spaces folded, at most 80 characters;
 * null for nothing usable.
 */
export function handleOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const folded = value
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // By characters rather than UTF-16 units, so a cut never splits one in two.
  const cleaned = [...folded].slice(0, CHAT_HANDLE_MAX).join('').trim();
  return cleaned || null;
}
