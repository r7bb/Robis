import type { contracts, ResponseOf } from '@robis/shared';

/** A profile as the page holds it (B2). */
export type ProfileData = ResponseOf<(typeof contracts)['profiles.get']>;

export const profileKey = (workspaceId: string, userId: string) =>
  ['profile', workspaceId, userId] as const;

/** Whether a profile says nothing about who its person is yet: no bio and no intro. */
export function saysNothingAbout(person: { bio?: string | null; intro?: string | null }): boolean {
  return !person.bio?.trim() && !person.intro?.trim();
}

/** Sites people link to most, by the name people call them. */
const SITE_NAMES: Readonly<Record<string, string>> = {
  'github.com': 'GitHub',
  'gitlab.com': 'GitLab',
  'linkedin.com': 'LinkedIn',
  'x.com': 'X',
  'twitter.com': 'X',
  'dribbble.com': 'Dribbble',
  'behance.net': 'Behance',
  'medium.com': 'Medium',
  'youtube.com': 'YouTube',
  'instagram.com': 'Instagram',
  'mastodon.social': 'Mastodon',
  'bsky.app': 'Bluesky',
};

/**
 * A link as a profile shows it: the site's name when it is a well-known one
 * ("GitHub"), and the address without its scheme ("github.com/rohit").
 */
export function linkShown(href: string): { site: string; text: string } {
  const url = new URL(href);
  const host = url.hostname.replace(/^www\./, '');
  const text = `${host}${url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')}`;
  return { site: SITE_NAMES[host] ?? 'Link', text };
}

/** "December 2026": when someone joined, as a profile says it. */
export function joinedLabel(joinedAt: string): string {
  return new Date(joinedAt).toLocaleDateString('en-GB', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
