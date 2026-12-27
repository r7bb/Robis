import type { Tx } from '@robis/database';
import { type DecisionActor, type Role, shiftDay } from '@robis/shared';
import {
  type DecisionInput,
  decideDecision,
  type OptionInput,
  proposeDecision,
  tellFollowers,
  type Writer,
} from '../decisions/write.ts';
import { storeMessage } from '../routes/message-post.ts';

/**
 * Decisions for demo data, made through the same writes as the decisions
 * routes, so each has its number, its options, its followers and its audit
 * events, and a decided one's words are hashed into its `decision.decided`
 * event and verify as intact. One set shows each state a team meets: one
 * decided and standing, one decided and later superseded by another, one
 * decided with a day to look at it again, and one proposed from a chat
 * message, waiting for its owner to decide it.
 */

/** What one demo decision says. */
export type DemoDecision = {
  title: string;
  statement: string;
  rationale: string;
  confidence: 'low' | 'medium' | 'high';
  options: readonly OptionInput[];
};

export type DemoDecisionSet = {
  /** Decided, and still standing. */
  decided: DemoDecision;
  /** Decided first, then superseded by `replacement`, itself decided. */
  superseded: DemoDecision;
  replacement: DemoDecision;
  /** Decided, with a day to look at it again this many days from today. */
  revisit: DemoDecision & { revisitInDays: number };
  /** Proposed from this chat message, posted first, and left for its owner to decide. */
  fromMessage: DemoDecision & { message: string };
};

/** Where and by whom: the person proposes, owns and decides each one. */
export type DemoDecisionPlace = {
  workspaceId: string;
  /** The board they are about, if any. */
  projectId: string | null;
  /** The room the source message is posted in. */
  channelId: string;
  decider: { id: string; role: Role };
  /** Who wrote the message the last one is made from: a person in the workspace. */
  messageAuthorId: string;
  /** Today on the maker's clock, as YYYY-MM-DD: the day to look again counts from it. */
  today: string;
  requestId?: string | null;
};

/** The ids made, by the part each plays. */
export type DemoDecisionIds = {
  decided: string;
  superseded: string;
  replacement: string;
  revisit: string;
  fromMessage: string;
  messageId: string;
};

const inputOf = (
  decision: DemoDecision,
  place: DemoDecisionPlace,
  extra: Partial<DecisionInput> = {},
): DecisionInput => ({
  title: decision.title,
  statement: decision.statement,
  rationale: decision.rationale,
  confidence: decision.confidence,
  options: decision.options,
  ownerId: place.decider.id,
  projectId: place.projectId,
  ...extra,
});

/** Make the set in this workspace, inside the caller's transaction. */
export async function addDemoDecisions(
  tx: Tx,
  place: DemoDecisionPlace,
  set: DemoDecisionSet,
): Promise<DemoDecisionIds> {
  const { workspaceId, decider } = place;
  const actor = { id: decider.id, kind: 'human' as const, requestId: place.requestId ?? null };
  const reader: DecisionActor = { id: decider.id, role: decider.role, agent: false };
  const writer: Writer = { actor, reader, agent: false };
  const propose = (
    decision: DemoDecision,
    extra: Partial<DecisionInput> = {},
    replaces: { id: string; how: 'supersede' } | null = null,
  ) => proposeDecision(tx, workspaceId, writer, inputOf(decision, place, extra), replaces);
  const decide = async (id: string) => {
    const decided = await decideDecision(tx, workspaceId, id, actor, reader);
    if (decided.replaced) await tellFollowers(tx, workspaceId, actor.id, decided.replaced);
  };

  const superseded = await propose(set.superseded);
  await decide(superseded);
  const decided = await propose(set.decided);
  await decide(decided);
  const revisitOn = shiftDay(place.today, set.revisit.revisitInDays);
  const revisit = await propose(set.revisit, { revisitOn });
  await decide(revisit);
  const replacement = await propose(set.replacement, {}, { id: superseded, how: 'supersede' });
  await decide(replacement);
  const message = await storeMessage(tx, {
    workspaceId,
    channelId: place.channelId,
    authorId: place.messageAuthorId,
    body: set.fromMessage.message,
  });
  const fromMessage = await propose(set.fromMessage, {
    sources: [{ kind: 'message', refId: message.id }],
  });
  return { decided, superseded, replacement, revisit, fromMessage, messageId: message.id };
}

/**
 * The demo workspace's decisions, about the website relaunch its board,
 * document and meeting are about.
 */
export const RELAUNCH_DECISIONS: DemoDecisionSet = {
  decided: {
    title: 'Five items in the top navigation',
    statement:
      'The top bar has five items, the same on every page: Home, Work, Pricing, About and Contact.',
    rationale:
      'Five fit across a small phone without a menu button, and the same bar everywhere means nobody gets lost. A demo decision.',
    confidence: 'high',
    options: [
      { label: 'Five items across the top', chosen: true },
      {
        label: 'A menu behind a button on every screen',
        chosen: false,
        reason: 'One more tap for everything, on every page.',
      },
    ],
  },
  superseded: {
    title: 'Redirect only the most visited old addresses',
    statement:
      'Before launch, the fifty most visited old addresses redirect to their new pages; the rest show the new page-not-found page with a search box.',
    rationale:
      'Setting up every redirect looked like days of work, and most old addresses get almost no visits. A demo decision.',
    confidence: 'medium',
    options: [
      { label: 'Redirect the fifty most visited', chosen: true },
      {
        label: 'Redirect every old address',
        chosen: false,
        reason: 'Looked like days of work for addresses nobody visits.',
      },
    ],
  },
  replacement: {
    title: 'Redirect every old address',
    statement: 'Every old address redirects to its new page from launch day.',
    rationale:
      'Listing the old addresses took a morning and came to under two hundred, and old blog posts link to many that are rarely visited. A demo decision.',
    confidence: 'high',
    options: [
      { label: 'Redirect every old address', chosen: true },
      {
        label: 'Redirect the fifty most visited',
        chosen: false,
        reason: 'Links in the old blog posts would break.',
      },
    ],
  },
  revisit: {
    title: 'Launch without a dark theme',
    statement:
      'The new site launches with the light theme only; a dark theme waits until after Relaunch 1.0.',
    rationale:
      'A dark theme would mean checking every page twice while the redirects and the contact form still need the time. Someone asked for one in triage, so it is worth looking at again once the site is out. A demo decision.',
    confidence: 'medium',
    revisitInDays: 28,
    options: [
      { label: 'Light theme only at launch', chosen: true },
      {
        label: 'Build the dark theme before launch',
        chosen: false,
        reason: 'Every page would need checking twice before launch.',
      },
    ],
  },
  fromMessage: {
    message:
      'Can we agree that every page gets tried on a real small phone before it goes into review? The contact form bug would have shown up on day one.',
    title: 'Try every page on a small phone before review',
    statement:
      'No page goes into review until someone has opened it on a real small phone and tapped through it.',
    rationale:
      'The contact form bug only shows on a real phone: a narrow window on a computer hides it. A demo decision: decide it, or change it first.',
    confidence: 'high',
    options: [],
  },
};
