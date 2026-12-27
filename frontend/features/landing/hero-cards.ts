/**
 * What the cards on the landing's board say (`tile-board.tsx`): a key, a
 * title, an owner and when it is due, as an issue card in the app shows
 * them. Made up for the page, like the example card further down
 * (`answers.tsx`): the people and the work are invented, never a customer.
 *
 * A card keeps its words as it moves, and new work arriving in To do takes
 * the next words in turn that the board is not already showing
 * (`tile-board-model.ts`), so the same card is never on it twice. There
 * are twice as many as the board holds, so the turn goes round slowly.
 */

export type HeroCard = {
  /** The issue's key, as the app writes it. */
  readonly key: string;
  readonly title: string;
  /** The owner's first name; the card draws their initial. */
  readonly owner: string;
  /** When it is due, as the card's due mark reads. */
  readonly due: string;
};

export const HERO_CARDS: readonly HeroCard[] = [
  { key: 'RB-142', title: 'Saved cards fail at checkout', owner: 'Mia', due: 'Fri' },
  { key: 'RB-138', title: 'Offline edits sent twice', owner: 'Priya', due: 'Today' },
  { key: 'RB-151', title: 'Export a month of invoices', owner: 'Tomás', due: 'Mon' },
  { key: 'RB-145', title: 'Login loop on Safari', owner: 'Sam', due: 'Today' },
  { key: 'RB-157', title: 'Calendar in dark mode', owner: 'Kenji', due: '9 Jan' },
  { key: 'RB-149', title: 'Faster search on big boards', owner: 'Alex', due: 'Wed' },
  { key: 'RB-160', title: 'Welcome email wording', owner: 'Noor', due: 'Thu' },
  { key: 'RB-163', title: 'Retry failed uploads', owner: 'Lena', due: 'Tue' },
  { key: 'RB-166', title: 'Release notes for 2.4', owner: 'Ines', due: 'Fri' },
  { key: 'RB-152', title: 'Book rooms from a meeting', owner: 'Ade', due: '14 Jan' },
  { key: 'RB-168', title: 'Undo a moved card', owner: 'Ravi', due: 'Mon' },
  { key: 'RB-170', title: 'Show who is typing', owner: 'Hana', due: 'Wed' },
  { key: 'RB-171', title: 'Fix the date picker on phones', owner: 'Jonas', due: 'Tomorrow' },
  { key: 'RB-174', title: 'Price page in Spanish', owner: 'Elif', due: '12 Jan' },
  { key: 'RB-175', title: 'Remind owners a day early', owner: 'Omar', due: 'Thu' },
  { key: 'RB-178', title: 'Archive last year’s boards', owner: 'Zoe', due: '20 Jan' },
];

/** The words at this place in the list, going round it. */
export function cardFor(index: number): HeroCard {
  const at = ((index % HERO_CARDS.length) + HERO_CARDS.length) % HERO_CARDS.length;
  const card = HERO_CARDS[at];
  if (!card) throw new Error('the landing has cards to show');
  return card;
}

/** Whether a due mark is pressing, so the card marks it: due today. */
export function dueSoon(due: string): boolean {
  return due === 'Today';
}
