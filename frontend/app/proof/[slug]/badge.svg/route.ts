import { type BadgeRead, badgeFace, badgeSvg } from '../../../../features/proof/proof-badge.ts';
import { publicProof } from '../../../../lib/server-api.ts';

/**
 * A proof of work page's README badge (proof-badge.ts), read fresh like the
 * page and kept by caches for a few minutes, so a page taken down shows as
 * taken down soon after. Always a picture, never an error page; never
 * indexed, and it runs nothing.
 */
export const dynamic = 'force-dynamic';

const READ_SECONDS = 300;
const UNREAD_SECONDS = 60;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> },
): Promise<Response> {
  const { slug } = await params;
  const proof: BadgeRead = await publicProof(slug, request.headers.get('x-forwarded-for')).catch(
    (error: unknown) => {
      console.warn(`proof badge: the page could not be read: ${String(error)}`);
      return 'unread' as const;
    },
  );
  const seconds = proof === 'unread' ? UNREAD_SECONDS : READ_SECONDS;
  return new Response(badgeSvg(badgeFace(proof)), {
    headers: {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': `public, max-age=${seconds}`,
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'",
      'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex, nofollow',
    },
  });
}
