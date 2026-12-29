/**
 * The Social extras pack (X6): the parts of Robis that are for fun rather
 * than for keeping what a team decides, behind one switch an owner turns:
 * stories, a picture a day (sometimes as a meme) and Different shots.
 * Nothing in the pack is deleted when it is off; it is hidden, and its
 * routes are refused.
 *
 * A workspace stores `true`, `false` or nothing. Nothing is what every
 * workspace made before the pack has, and means "as before": the pack is
 * not in the way, and each extra keeps its own switch (stories theirs,
 * the picture and the shots their chosen agent). New workspaces are made
 * with it off, and turning on a mode for a course (or, later, an
 * organization) turns off one nobody has chosen for.
 */

/** What the pack holds, in the order the settings name them. */
export const SOCIAL_EXTRAS = ['stories', 'pictures', 'memes', 'shots'] as const;
export type SocialExtra = (typeof SOCIAL_EXTRAS)[number];

/** Whether the pack is on, from what the workspace stores: only `false` is off. */
export function socialExtrasOn(stored: boolean | null | undefined): boolean {
  return stored !== false;
}

/**
 * What a workspace that turns on a mode for a course or an organization
 * stores next: off if nobody has chosen, and whatever an owner chose kept.
 */
export function socialExtrasForMode(stored: boolean | null): boolean {
  return stored ?? false;
}
