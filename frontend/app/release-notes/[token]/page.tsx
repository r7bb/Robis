import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicNotes } from '../../../features/release-notes/public-notes.tsx';
import { publicReleaseNotes } from '../../../lib/server-api.ts';

/**
 * A published release's notes, at the address the team shared. Rendered on
 * the server on every request, never cached, so taking the page down ends
 * it at once; any address that is not a live page is not found.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Release notes',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  // Nothing on the page is a link, and phones should not make one either.
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function ReleaseNotesPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const notes = await publicReleaseNotes(token);
  if (!notes) notFound();
  return <PublicNotes notes={notes} />;
}
