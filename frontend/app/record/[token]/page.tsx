import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { PublicRecordPage } from '../../../features/public-record/public-record.tsx';
import { publicRecord } from '../../../lib/server-api.ts';
import { siteOrigin } from '../../../lib/site-origin.ts';

/**
 * An organization's public record (O6), at the address its owner shared.
 * Rendered on the server on every request, never cached, so turning it
 * off ends it at once; any address that is not a live record is not found.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Public record',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function PublicRecordRoute({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const record = await publicRecord(token, (await headers()).get('x-forwarded-for'));
  if (!record) notFound();
  return <PublicRecordPage record={record} token={token} origin={siteOrigin()} />;
}
