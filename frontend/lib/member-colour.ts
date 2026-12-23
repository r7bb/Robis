import { TINT_CLASSES, type Tint, tintOf } from './tints.ts';

/**
 * The colour a member wears in chat: their name at the top of a run of
 * their messages, so a busy room reads as people, not lines, as a WhatsApp
 * group does.
 *
 * It is the tint their initials already wear (`components/ui/avatar.tsx`
 * draws those from `tintOf` on the same id), so a face and a name agree on
 * every screen and every visit. Pure and deterministic: the same id gives
 * the same colour on the server's render and in the browser.
 *
 * Names are written in the tint's ink, never its block: the ink is the
 * readable one, deep on a light theme and bright on a dark one, and clears
 * 4.5:1 on a message bubble in every theme (tests/member-colour.test.ts).
 */
export function memberTint(userId: string): Tint {
  return tintOf(userId);
}

/** The text class for a member's name, written out in full for Tailwind's scanner. */
export function memberNameClass(userId: string): string {
  return TINT_CLASSES[memberTint(userId)].ink;
}
