import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicRequestFormPage } from '../../../features/request-form/public-request-form.tsx';
import { publicRequestForm } from '../../../lib/server-api.ts';

/**
 * A project's request form, at the link its admins shared: people without
 * an account send a request into the project's triage. Rendered on the
 * server on every request, never cached, so turning the form off or taking
 * a new link ends this one at once; any address that is not a form that is
 * on is not found.
 */
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Send a request',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  formatDetection: { telephone: false, email: false, address: false },
};

export default async function RequestFormPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const form = await publicRequestForm(token);
  if (!form) notFound();
  // The server's clock, the one the API reads the time taken against.
  return <PublicRequestFormPage form={form} token={token} startedAt={Date.now()} />;
}
