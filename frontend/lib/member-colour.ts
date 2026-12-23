import type { Avatar } from '@robis/shared';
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
 * Names are written in the tint's name colour, never its block: as bright
 * as the ink on a dark theme and a mid-tone on a light one (the ink there
 * is so deep that every name would read as black), and it clears 4.5:1 on
 * a message bubble in every theme (tests/member-colour.test.ts).
 */
export function memberTint(userId: string, avatar?: Avatar | null): Tint {
  // A generated picture draws its initials from its own seed (`Avatar`), so the name follows it.
  return tintOf(avatar?.kind === 'generated' ? avatar.seed : userId);
}

/** The text class for a member's name, written out in full for Tailwind's scanner. */
export function memberNameClass(userId: string, avatar?: Avatar | null): string {
  return TINT_CLASSES[memberTint(userId, avatar)].name;
}
