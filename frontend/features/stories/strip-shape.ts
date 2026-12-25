/**
 * How the feed offers stories: the strip of people, held room while it is
 * not yet known, a Story button beside the post box when nobody has one
 * (a whole card for a lone “Add yours” pushed the posts down), or nothing.
 */
export type FeedStoriesShape = 'hold' | 'strip' | 'button' | 'none';

export function feedStoriesShape(at: {
  /** The workspace not loaded yet, so whether it has stories is not known. */
  loading: boolean;
  enabled: boolean;
  /** The list of stories has come back. */
  listed: boolean;
  canPost: boolean;
  /** People with a story up. */
  authors: number;
  /** Your stories saved on this device, waiting for the network. */
  waiting: number;
  /** Whether the post box shows, to carry the button. */
  composer: boolean;
}): FeedStoriesShape {
  if (at.loading) return 'hold';
  if (!at.enabled) return 'none';
  if (!at.listed) return 'hold';
  if (at.authors > 0 || at.waiting > 0) return 'strip';
  if (!at.canPost) return 'none';
  return at.composer ? 'button' : 'strip';
}
