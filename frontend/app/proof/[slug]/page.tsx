import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { proofDescription, proofTitle } from '../../../features/proof/proof-words.ts';
import { PublicProofPage } from '../../../features/proof/public-proof.tsx';
import { publicProof } from '../../../lib/server-api.ts';
import { siteOrigin } from '../../../lib/site-origin.ts';

/**
 * A proof of work page, at the address its owner shared. Rendered on the
 * server on every request, never cached, so taking it down ends it at once;
 * an address that never was a page, or one taken down, is not found.
 * Search engines are asked to stay away unless the owner said otherwise.
 */
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

const UNLISTED = { index: false, follow: false };

/** One read per view: the metadata and the page share it, so a view costs one of the reader's network allowance. */
const proofFor = cache(async (slug: string) =>
  publicProof(slug, (await headers()).get('x-forwarded-for')),
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const proof = await proofFor(slug).catch(() => null);
  if (!proof || proof === 'gone') {
    return { title: 'Proof of work', robots: UNLISTED, referrer: 'no-referrer' };
  }
  const title = proofTitle(proof.summary);
  const description = proofDescription(proof.summary);
  return {
    title,
    description,
    robots: proof.listed ? { index: true, follow: false } : UNLISTED,
    referrer: 'no-referrer',
    formatDetection: { telephone: false, email: false, address: false },
    openGraph: { title, description, type: 'profile' },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function ProofPage({ params }: Props) {
  const { slug } = await params;
  const proof = await proofFor(slug);
  if (!proof || proof === 'gone') notFound();
  return <PublicProofPage proof={proof} origin={siteOrigin()} />;
}
