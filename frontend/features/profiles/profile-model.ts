import type { contracts, ResponseOf } from '@robis/shared';

/** A profile as the page holds it (B2). */
export type ProfileData = ResponseOf<(typeof contracts)['profiles.get']>;

export const profileKey = (workspaceId: string, userId: string) =>
  ['profile', workspaceId, userId] as const;

/** Whether a profile says nothing about who its person is yet: no bio and no intro. */
export function saysNothingAbout(person: { bio?: string | null; intro?: string | null }): boolean {
  return !person.bio?.trim() && !person.intro?.trim();
}
