import { cardDate } from '../../../features/share-card/card-text.ts';
import { CARD_SIZE, shareCard } from '../../../features/share-card/share-card.tsx';
import { publicReleaseNotes } from '../../../lib/server-api.ts';

/**
 * A shared release, as a link picture: its title and the day it shipped,
 * read fresh like the page, so a page taken down stops showing them too.
 * The notes themselves stay on the page.
 */
export const dynamic = 'force-dynamic';
export const alt = 'Release notes';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const notes = await publicReleaseNotes(token).catch(() => null);
  if (!notes)
    return shareCard({ eyebrow: 'Release notes', title: 'Release notes', keep: 'private' });
  return shareCard({
    eyebrow: `Release notes · ${cardDate(notes.shippedOn)}`,
    title: notes.title,
    keep: 'private',
  });
}
