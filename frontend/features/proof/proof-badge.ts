import type { PublicProof } from '../../lib/server-api.ts';
import { BADGE_LABEL } from './proof-share.ts';

/**
 * A proof of work page as a small README badge: "Robis proof" and the
 * months it covers, in the brand's lime. A page taken down, one that never
 * was, or one that cannot be read just now gets a plain grey badge saying
 * so, never an error, so a README shows the page's state rather than a
 * broken picture. It names no one: the page does that.
 */

/** A proof as read for the badge: `unread` when the read failed. */
export type BadgeRead = PublicProof | 'gone' | 'unread' | null;

export type BadgeFace = { value: string; live: boolean };

const HEIGHT = 20;
const FONT_SIZE = 11;
const BASELINE = 14;
// An estimate of Verdana at 11px, a little wide so no word is clipped.
const CHAR_WIDTH = 7;
const PADDING = 10;

const LABEL_FILL = '#0e0e0e';
const LABEL_INK = '#ffffff';
const LIVE_FILL = '#bef246';
const LIVE_INK = '#121606';
const PLAIN_FILL = '#e4e4e0';
const PLAIN_INK = '#2a2a2a';

const NOT_LIVE: Record<'gone' | 'unread' | 'missing', string> = {
  gone: 'taken down',
  unread: 'unavailable',
  missing: 'not found',
};

/** What the badge's right half says, and whether the page is live. */
export function badgeFace(proof: BadgeRead): BadgeFace {
  if (proof === 'gone' || proof === 'unread') return { value: NOT_LIVE[proof], live: false };
  if (!proof) return { value: NOT_LIVE.missing, live: false };
  return { value: periodWords(proof.summary.period), live: true };
}

/** "Nov 2026", or "Oct 2026 to Nov 2026" when the period spans months. */
function periodWords(period: { from: string; to: string }): string {
  const from = monthYear(period.from);
  const to = monthYear(period.to);
  return from === to ? to : `${from} to ${to}`;
}

function monthYear(day: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** Text made safe to place in SVG, as words or inside an attribute. */
export function escapeXml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function widthOf(text: string): number {
  return text.length * CHAR_WIDTH + PADDING * 2;
}

/** The badge as an SVG document, every word escaped. */
export function badgeSvg(face: BadgeFace): string {
  const label = escapeXml(BADGE_LABEL);
  const value = escapeXml(face.value);
  const named = escapeXml(`${BADGE_LABEL}: ${face.value}`);
  const left = widthOf(BADGE_LABEL);
  const right = widthOf(face.value);
  const width = left + right;
  const fill = face.live ? LIVE_FILL : PLAIN_FILL;
  const ink = face.live ? LIVE_INK : PLAIN_INK;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" role="img" aria-label="${named}">`,
    `<title>${named}</title>`,
    `<clipPath id="r"><rect width="${width}" height="${HEIGHT}" rx="3"/></clipPath>`,
    '<g clip-path="url(#r)">',
    `<rect width="${left}" height="${HEIGHT}" fill="${LABEL_FILL}"/>`,
    `<rect x="${left}" width="${right}" height="${HEIGHT}" fill="${fill}"/>`,
    '</g>',
    `<g font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="${FONT_SIZE}" text-anchor="middle">`,
    `<text x="${left / 2}" y="${BASELINE}" fill="${LABEL_INK}">${label}</text>`,
    `<text x="${left + right / 2}" y="${BASELINE}" fill="${ink}">${value}</text>`,
    '</g>',
    '</svg>',
  ].join('');
}
