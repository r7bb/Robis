import { headers } from 'next/headers';
import { NAMES_NOTE, proofDay, proofTitle } from '../../../features/proof/proof-words.ts';
import { CARD_SIZE, shareCard } from '../../../features/share-card/share-card.tsx';
import { publicProof } from '../../../lib/server-api.ts';

/**
 * A shared proof of work page, as a link picture: whose work, where and
 * when, read fresh like the page, so a page taken down stops showing them.
 * The counts stay on the page. Never indexed as a picture of its own,
 * whatever the page says.
 */
export const dynamic = 'force-dynamic';
export const alt = 'Proof of work';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const proof = await publicProof(slug, (await headers()).get('x-forwarded-for')).catch(() => null);
  const card =
    !proof || proof === 'gone'
      ? await shareCard({ eyebrow: 'Proof of work', title: 'Proof of work', keep: 'private' })
      : await shareCard({
          eyebrow: 'Proof of work · signed by Robis',
          title: proofTitle(proof.summary),
          detail: `${proofDay(proof.summary.period.from)} to ${proofDay(proof.summary.period.to)}. ${NAMES_NOTE}`,
          keep: 'private',
        });
  card.headers.set('x-robots-tag', 'noindex, nofollow');
  return card;
}
