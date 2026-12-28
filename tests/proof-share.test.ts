import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ProofSummary } from '@robis/shared';
import { badgeFace, badgeSvg, escapeXml } from '@robis/web/features/proof/proof-badge.ts';
import {
  badgeMarkdown,
  linkedInAddUrl,
  proofBadgeUrl,
  proofPageUrl,
} from '@robis/web/features/proof/proof-share.ts';
import type { PublicProof } from '@robis/web/lib/server-api.ts';

/**
 * Sharing a proof of work page: LinkedIn's add-to-profile address filled in
 * from the page, a README badge that says the months or that the page is
 * gone, and a Share section shown only on a live page.
 */

const ORIGIN = new URL('https://robis.example');
const SLUG = 'AAAAAAAAAAAAAAAAAAAAAA';

const SUMMARY: ProofSummary = {
  format: 'robis-proof',
  version: 1,
  issuer: 'https://robis.example',
  slug: SLUG,
  person: { name: 'Ada Lovelace', username: 'ada' },
  workspace: { name: 'R&D <team> "4"', members: 5 },
  period: { from: '2026-10-01', to: '2026-11-30', timeZone: 'UTC' },
  categories: [{ category: 'finished', count: 12, minutes: null, source: 'audit_trail' }],
  publishedAt: '2026-12-01T09:00:00.000Z',
};

const PROOF = { summary: SUMMARY, file: {}, listed: false } as unknown as PublicProof;

const withPeriod = (from: string, to: string): PublicProof =>
  ({ ...PROOF, summary: { ...SUMMARY, period: { ...SUMMARY.period, from, to } } }) as PublicProof;

const ROOT = join(import.meta.dir, '..', 'frontend');
const source = (path: string) => readFileSync(join(ROOT, path), 'utf8');

describe('the LinkedIn address', () => {
  test('asks LinkedIn to add a certification from Robis, with the page and its slug', () => {
    const url = new URL(linkedInAddUrl(PROOF, ORIGIN) ?? '');
    expect(`${url.origin}${url.pathname}`).toBe('https://www.linkedin.com/profile/add');
    expect(url.searchParams.get('startTask')).toBe('CERTIFICATION_NAME');
    expect(url.searchParams.get('name')).toBe('Proof of work in R&D <team> "4"');
    expect(url.searchParams.get('organizationName')).toBe('Robis');
    expect(url.searchParams.get('certUrl')).toBe(`https://robis.example/proof/${SLUG}`);
    expect(url.searchParams.get('certId')).toBe(SLUG);
  });

  test('encodes every value, so a name cannot add or change a field', () => {
    const url = linkedInAddUrl(PROOF, ORIGIN) ?? '';
    expect(url).toContain('name=Proof%20of%20work%20in%20R%26D%20%3Cteam%3E%20%224%22');
    expect(url).toContain(`certUrl=https%3A%2F%2Frobis.example%2Fproof%2F${SLUG}`);
    expect(url.split('&')).toHaveLength(7);
  });

  test('is issued in the month the period ends, without a leading zero', () => {
    const url = new URL(linkedInAddUrl(withPeriod('2026-08-15', '2027-03-02'), ORIGIN) ?? '');
    expect(url.searchParams.get('issueYear')).toBe('2027');
    expect(url.searchParams.get('issueMonth')).toBe('3');
  });

  test('there is none for a page taken down or one that never was', () => {
    expect(linkedInAddUrl('gone', ORIGIN)).toBeNull();
    expect(linkedInAddUrl(null, ORIGIN)).toBeNull();
  });
});

describe('the README badge', () => {
  test('the Markdown shows the badge and links to the page', () => {
    expect(proofPageUrl(ORIGIN, SLUG)).toBe(`https://robis.example/proof/${SLUG}`);
    expect(proofBadgeUrl(ORIGIN, SLUG)).toBe(`https://robis.example/proof/${SLUG}/badge.svg`);
    expect(badgeMarkdown(ORIGIN, SLUG)).toBe(
      `[![Robis proof](https://robis.example/proof/${SLUG}/badge.svg)](https://robis.example/proof/${SLUG})`,
    );
  });

  test('a live page shows its months, one month once', () => {
    expect(badgeFace(PROOF)).toEqual({ value: 'Oct 2026 to Nov 2026', live: true });
    expect(badgeFace(withPeriod('2026-11-01', '2026-11-30'))).toEqual({
      value: 'Nov 2026',
      live: true,
    });
  });

  test('a page gone, never there or not readable gets a plain badge, not an error', () => {
    expect(badgeFace('gone')).toEqual({ value: 'taken down', live: false });
    expect(badgeFace(null)).toEqual({ value: 'not found', live: false });
    expect(badgeFace('unread')).toEqual({ value: 'unavailable', live: false });
    const svg = badgeSvg(badgeFace('gone'));
    expect(svg).toStartWith('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(svg).toContain('>taken down</text>');
    expect(svg).toContain('aria-label="Robis proof: taken down"');
    expect(svg).not.toContain('#bef246');
  });

  test('a live badge is lime and says the period', () => {
    const svg = badgeSvg(badgeFace(PROOF));
    expect(svg).toContain('#bef246');
    expect(svg).toContain('>Robis proof</text>');
    expect(svg).toContain('>Oct 2026 to Nov 2026</text>');
  });

  test('every word is escaped, in text and in attributes', () => {
    expect(escapeXml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&apos;y&apos;&gt;&amp;&lt;/a&gt;',
    );
    const svg = badgeSvg({ value: '"><script>alert(1)</script>', live: true });
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&quot;&gt;&lt;script&gt;');
  });

  test('the route always answers with a picture, cached briefly and not indexed', () => {
    const route = source('app/proof/[slug]/badge.svg/route.ts');
    expect(route).toContain("'content-type': 'image/svg+xml; charset=utf-8'");
    expect(route).toContain("'x-robots-tag': 'noindex, nofollow'");
    expect(route).toMatch(/'cache-control': `public, max-age=\$\{seconds\}`/);
    expect(route).toContain('publicProof(slug');
    expect(route).toContain("return 'unread' as const");
    expect(route).not.toContain('status:');
  });
});

describe('the Share section', () => {
  test('the page renders only a live proof, so the section shows only on one', () => {
    const page = source('app/proof/[slug]/page.tsx');
    const goneAt = page.indexOf("if (!proof || proof === 'gone') notFound();");
    const renderAt = page.indexOf('<PublicProofPage proof={proof}');
    expect(goneAt).toBeGreaterThan(-1);
    expect(renderAt).toBeGreaterThan(goneAt);
    expect(source('features/proof/public-proof.tsx')).toContain(
      '<ProofShareArea proof={proof} origin={origin} />',
    );
  });

  test('the section hides itself when there is no LinkedIn address, and opens LinkedIn safely', () => {
    const area = source('features/proof/proof-share-area.tsx');
    expect(area).toContain('const linkedIn = linkedInAddUrl(proof, origin);');
    expect(area).toContain('if (!linkedIn) return null;');
    expect(area).toContain('target="_blank" rel="noopener noreferrer"');
    expect(area).toContain('<CopyText text={markdown}');
  });
});
