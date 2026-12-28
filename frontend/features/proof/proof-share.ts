import type { PublicProof } from '../../lib/server-api.ts';

/**
 * The addresses a proof of work page is shared by: the page itself, its
 * README badge and LinkedIn's form for adding a certification, filled in
 * with the page. Only a live page has them; one taken down, or one that
 * never was, has none.
 */

const LINKEDIN_ADD = 'https://www.linkedin.com/profile/add';

/** What the badge's picture is called in the Markdown, and its left half. */
export const BADGE_LABEL = 'Robis proof';

type Readable = PublicProof | 'gone' | null;

/** The page's whole address, as a link elsewhere needs it. */
export function proofPageUrl(origin: URL, slug: string): string {
  return new URL(`/proof/${encodeURIComponent(slug)}`, origin).toString();
}

/** The badge's whole address, so a README on another site can show it. */
export function proofBadgeUrl(origin: URL, slug: string): string {
  return new URL(`/proof/${encodeURIComponent(slug)}/badge.svg`, origin).toString();
}

/**
 * LinkedIn's documented add-to-profile address, filled in: the page as a
 * certification issued by Robis in the month its period ends, with the
 * page's address and slug. Every value is encoded. None for a page that is
 * not live.
 */
export function linkedInAddUrl(proof: Readable, origin: URL): string | null {
  if (!proof || proof === 'gone') return null;
  const { slug, workspace, period } = proof.summary;
  const [year, month] = period.to.split('-');
  const fields: readonly (readonly [string, string])[] = [
    ['startTask', 'CERTIFICATION_NAME'],
    ['name', `Proof of work in ${workspace.name}`],
    ['organizationName', 'Robis'],
    ['issueYear', String(Number(year))],
    ['issueMonth', String(Number(month))],
    ['certUrl', proofPageUrl(origin, slug)],
    ['certId', slug],
  ];
  const query = fields.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join('&');
  return `${LINKEDIN_ADD}?${query}`;
}

/** The Markdown for a README: the badge, linking to the page. */
export function badgeMarkdown(origin: URL, slug: string): string {
  return `[![${BADGE_LABEL}](${proofBadgeUrl(origin, slug)})](${proofPageUrl(origin, slug)})`;
}
