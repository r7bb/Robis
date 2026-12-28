import type { Tx } from '@robis/database';
import type { RetroColumn, Role } from '@robis/shared';
import { addRetroCard, retroCardToDecision, startRetro, voteOnCard } from '../retros/write.ts';

/**
 * A retrospective for demo data, made through the same writes as the
 * retrospective routes: started on a cycle just ended, with cards in each
 * column by the people who wrote them, a few +1s, and one card turned into
 * a decision on the board, waiting for its owner to decide it. Left open,
 * so whoever looks round can add a card of their own.
 */

/** How far apart the cards are written. */
const CARD_SPACING_MS = 1000;

/** One card: what it says, where, who wrote it and who +1'd it, each by their key in `people`. */
export type DemoRetroCard = {
  column: RetroColumn;
  body: string;
  author: string;
  votes?: readonly string[];
  /** Turned into a decision by whoever started the retrospective. */
  toDecision?: true;
};

export type DemoRetroPlace = {
  workspaceId: string;
  projectId: string;
  /** The cycle it looks back on. */
  cycle: { id: string; name: string };
  /** Starts it and turns the card into a decision. */
  starter: { id: string; role: Role };
  /** People by the names the cards use; a card or a +1 by someone not here is left out. */
  people: ReadonlyMap<string, string>;
  requestId?: string | null;
};

export type DemoRetroIds = { retroId: string; cardIds: string[]; decisionId: string | null };

/** Make the retrospective in this workspace, inside the caller's transaction. */
export async function addDemoRetro(
  tx: Tx,
  place: DemoRetroPlace,
  cards: readonly DemoRetroCard[],
): Promise<DemoRetroIds> {
  const { workspaceId, starter } = place;
  const actor = { id: starter.id, kind: 'human' as const, requestId: place.requestId ?? null };
  const retro = await startRetro(tx, actor, {
    workspaceId,
    projectId: place.projectId,
    subjectKind: 'cycle',
    subjectId: place.cycle.id,
    name: place.cycle.name,
  });
  if (!retro) throw new Error(`The cycle ${place.cycle.name} has a retrospective already`);
  const cardIds: string[] = [];
  let decisionId: string | null = null;
  for (const [index, card] of cards.entries()) {
    const authorId = place.people.get(card.author);
    if (!authorId) continue;
    const cardId = await addRetroCard(tx, {
      workspaceId,
      retroId: retro.id,
      column: card.column,
      body: card.body,
      authorId,
      // A moment apart, in the order written: one transaction's rows all share its clock.
      createdAt: new Date(retro.createdAt.getTime() + (index + 1) * CARD_SPACING_MS),
    });
    cardIds.push(cardId);
    for (const voter of card.votes ?? []) {
      const userId = place.people.get(voter);
      if (userId) await voteOnCard(tx, { workspaceId, cardId, userId });
    }
    if (card.toDecision && !decisionId) {
      const reader = { id: starter.id, role: starter.role, agent: false };
      decisionId = await retroCardToDecision(tx, { actor, reader, agent: false }, retro, {
        id: cardId,
        body: card.body,
      });
    }
  }
  return { retroId: retro.id, cardIds, decisionId };
}
