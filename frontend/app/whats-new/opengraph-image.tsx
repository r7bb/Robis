import { CHANGELOG } from '../../features/landing/changelog.ts';
import { cardDate } from '../../features/share-card/card-text.ts';
import { CARD_SIZE, shareCard } from '../../features/share-card/share-card.tsx';

/** What's new, shared: the latest change, so the link says what is new today. */
// Drawn per request: the address on the card is the server's own, unknown at build.
export const dynamic = 'force-dynamic';
export const alt = 'What is new in Robis';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default function Image() {
  const latest = CHANGELOG[0];
  return shareCard({
    eyebrow: latest ? `What’s new · ${cardDate(latest.date)}` : 'What’s new',
    title: latest?.title ?? 'What’s new in Robis',
    detail: latest?.brief,
  });
}
