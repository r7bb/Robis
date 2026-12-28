import { proofDay, proofTitle } from '../../../features/proof/proof-words.ts';
import { CARD_SIZE, shareCard } from '../../../features/share-card/share-card.tsx';
import { publicProof } from '../../../lib/server-api.ts';

/**
 * A shared proof of work page, as a link picture: whose work, where and
 * when, read fresh like the page, so a page taken down stops showing them.
 * The counts stay on the page.
 */
export const dynamic = 'force-dynamic';
export const alt = 'Proof of work';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const proof = await publicProof(slug).catch(() => null);
  if (!proof || proof === 'gone') {
    return shareCard({ eyebrow: 'Proof of work', title: 'Proof of work', keep: 'private' });
  }
  const { period } = proof.summary;
  return shareCard({
    eyebrow: 'Proof of work · signed by Robis',
    title: proofTitle(proof.summary),
    detail: `${proofDay(period.from)} to ${proofDay(period.to)}`,
    keep: 'private',
  });
}
