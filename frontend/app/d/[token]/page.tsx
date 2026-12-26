import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { PublicDocumentPage } from '../../../features/documents/public-document.tsx';
import { publicDocument } from '../../../lib/server-api.ts';

/**
 * A document shared by link, at the address one of its editors gave out:
 * its text as it reads now, read only. Rendered on the server on every
 * request, never cached, so turning the link off or making a new one ends
 * this address at once; any address that is not a live link is not found.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Shared document',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  // Nothing on the page is a link but the footer's, and phones should not make one either.
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function SharedDocumentPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const document = await publicDocument(token, (await headers()).get('x-forwarded-for'));
  if (!document) notFound();
  return <PublicDocumentPage document={document} />;
}
