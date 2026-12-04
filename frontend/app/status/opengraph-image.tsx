import { CARD_SIZE, shareCard } from '../../features/share-card/share-card.tsx';
import { statusCardText } from '../../features/status/status-model.ts';
import { publicStatus } from '../../lib/server-api.ts';

/**
 * The status page as a link picture: the line across its top, and each
 * part's uptime, read when the picture is drawn and never kept, so a link
 * pasted during an outage says so.
 */
export const dynamic = 'force-dynamic';
export const alt = 'Robis status';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default async function Image() {
  const status = await publicStatus();
  if (!status) {
    return shareCard({ eyebrow: 'Status', title: 'Is Robis working?', keep: 'private' });
  }
  return shareCard({ eyebrow: 'Status', ...statusCardText(status.components), keep: 'private' });
}
