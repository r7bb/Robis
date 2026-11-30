import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicChangelog } from '../../../features/release-notes/public-changelog.tsx';
import { publicChangelog } from '../../../lib/server-api.ts';

/**
 * A workspace's public changelog, at the address it shared. Rendered on the
 * server on every request, never cached, so turning it off ends it at once.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Changelog',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function ChangelogPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const changelog = await publicChangelog(token);
  if (!changelog) notFound();
  return <PublicChangelog changelog={changelog} />;
}
