import { type DecisionState, topicWords } from '@robis/shared';

/**
 * Ask why, the part with no browser: which decision records answer a
 * question about a topic, best first. A topic word found in a decision's
 * title counts most, then in what it says, then in its reasons and the
 * options it weighed. A decision that holds too few of the topic's words
 * is left out, so an answer is always one on the record, never a guess.
 */

/** The words of a decision Sapha matches a topic against; reasons and options once read. */
export type DecisionText = {
  id: string;
  number: number;
  title: string;
  statement: string;
  status: DecisionState;
  rationale?: string | null;
  options?: readonly { label: string; reason: string | null }[];
};

/** How much a topic word counts where it is found. */
const WEIGHT = { title: 3, statement: 2, reasons: 1 } as const;

/** Decisions an answer shows at most. */
const WHY_SHOWN = 3;

/** Decisions read in full before the best are chosen: the closest by title and words. */
export const WHY_SHORTLIST = 8;

/** A topic word shorter than this matches only a whole word, never the start of one. */
const PREFIX_FROM = 4;

/** Standing decisions before proposed ones, and those before ones replaced since. */
const STATE_ORDER: Record<DecisionState, number> = {
  decided: 0,
  proposed: 1,
  superseded: 2,
  reversed: 2,
};

/** Whether a topic word is one of these words, or the start of one ("postgres", "postgresql"). */
function holds(words: ReadonlySet<string>, wanted: string): boolean {
  if (words.has(wanted)) return true;
  if (wanted.length < PREFIX_FROM) return false;
  for (const word of words) {
    const [short, long] = word.length < wanted.length ? [word, wanted] : [wanted, word];
    if (short.length >= PREFIX_FROM && long.startsWith(short)) return true;
  }
  return false;
}

/** The weight of one topic word in a decision: where it is found first, or none. */
function weightOf(wanted: string, fields: readonly (readonly [ReadonlySet<string>, number])[]) {
  return fields.find(([words]) => holds(words, wanted))?.[1] ?? 0;
}

/** A decision's reasons and options as one text. */
const reasonsOf = (decision: DecisionText) =>
  [
    decision.rationale ?? '',
    ...(decision.options ?? []).flatMap((option) => [option.label, option.reason ?? '']),
  ].join(' ');

/**
 * How well a decision answers a topic: the sum of its words' weights, and
 * how many of the topic's words it holds anywhere.
 */
export function matchOf(
  wanted: readonly string[],
  decision: DecisionText,
): { score: number; found: number } {
  const fields = [
    [new Set(topicWords(decision.title)), WEIGHT.title],
    [new Set(topicWords(decision.statement)), WEIGHT.statement],
    [new Set(topicWords(reasonsOf(decision))), WEIGHT.reasons],
  ] as const;
  const weights = wanted.map((word) => weightOf(word, fields));
  return {
    score: weights.reduce((sum, weight) => sum + weight, 0),
    found: weights.filter((weight) => weight > 0).length,
  };
}

/** At least half the topic's words, and never none, must be found for a decision to answer. */
const enoughFound = (found: number, asked: number) => found > 0 && found * 2 >= asked;

/**
 * The decisions that answer a topic, best first: by score, then a standing
 * decision before a proposed or replaced one, then the newest. At most
 * `limit`; none when no decision holds enough of the topic's words.
 */
export function rankDecisions<T extends DecisionText>(
  topic: string,
  decisions: readonly T[],
  limit: number = WHY_SHOWN,
): T[] {
  const wanted = topicWords(topic);
  if (wanted.length === 0) return [];
  return decisions
    .map((decision) => ({ decision, ...matchOf(wanted, decision) }))
    .filter((match) => enoughFound(match.found, wanted.length))
    .sort(
      (a, b) =>
        b.score - a.score ||
        STATE_ORDER[a.decision.status] - STATE_ORDER[b.decision.status] ||
        b.decision.number - a.decision.number,
    )
    .slice(0, limit)
    .map((match) => match.decision);
}

/**
 * The decisions worth reading in full, each once: the server's search hits
 * (it reads their reasons too) taken in turn with the closest here by
 * title and words, so neither crowds the other out.
 */
export function shortlistOf<T extends DecisionText>(
  topic: string,
  searched: readonly T[],
  recent: readonly T[],
): T[] {
  const known = new Map([...searched, ...recent].map((decision) => [decision.id, decision]));
  const local = rankDecisions(topic, [...known.values()], WHY_SHORTLIST);
  const turns = Array.from({ length: Math.max(searched.length, local.length) }, (_, at) => [
    searched[at],
    local[at],
  ]).flat();
  const byId = new Map(
    turns.flatMap((decision) => (decision ? [[decision.id, decision] as const] : [])),
  );
  return [...byId.values()].slice(0, WHY_SHORTLIST);
}

/** Who a decision is on the record as coming from, and when: whoever decided it, else proposed it. */
export function recordedBy(decision: {
  decidedAt: Date | string | null;
  decidedByName: string | null;
  proposedByName: string | null;
  ownerName: string | null;
  createdAt: Date | string;
}): { decided: boolean; name: string | null; at: Date | string } {
  if (decision.decidedAt) {
    return {
      decided: true,
      name: decision.decidedByName ?? decision.ownerName,
      at: decision.decidedAt,
    };
  }
  return {
    decided: false,
    name: decision.proposedByName ?? decision.ownerName,
    at: decision.createdAt,
  };
}
