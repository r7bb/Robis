import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicIdeasPage } from '../../../features/ideas/public-ideas.tsx';
import { publicIdeas } from '../../../lib/server-api.ts';

/**
 * A board's feedback page, at the link its admins shared: people without an
 * account read the ideas the team chose to show, vote, and post their own.
 * Rendered on the server on every request, never cached, so turning the
 * page off or taking a new link ends this one at once; any address that is
 * not a page that is on is not found.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Ideas',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function IdeasPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const page = await publicIdeas(token);
  if (!page) notFound();
  // The server's clock, the one the API reads the time taken against.
  return <PublicIdeasPage page={page} token={token} startedAt={Date.now()} />;
}
