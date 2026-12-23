import { CARD_SIZE, shareCard } from '../features/share-card/share-card.tsx';

/** The picture for a Robis link anywhere a page does not have its own. */
// Drawn per request: the address on the card is the server's own, unknown at build.
export const dynamic = 'force-dynamic';
export const alt = 'Robis: issues, documents, chat and meetings that keep working offline';
export const size = CARD_SIZE;
export const contentType = 'image/png';

export default function Image() {
  return shareCard({
    eyebrow: 'Issues, documents, chat and meetings',
    title: 'Keep working offline.',
    detail:
      'One workspace for the team that keeps working when the network does not, and catches up when it is back.',
  });
}
