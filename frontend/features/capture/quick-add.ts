/**
 * Quick capture reads the whole line: `Fix login fri @ana +Web #bug !high`
 * is "Fix login", due Friday, Ana's, on Web, labelled bug, high priority.
 * Each piece it takes is a chip under the field; a chip's × keeps that
 * piece as title text instead, and `\` before a prefix (`\#3`) keeps it
 * literal from the start. Nothing is guessed: a name, board or label not
 * found, or one matching several, stays text (with the matches offered).
 */

import {
  DUE_READING_DEFAULT,
  type DueReading,
  ISSUE_LABELS_MAX,
  type IssuePriority,
  readDueDay,
} from '@robis/shared';
import { captureTitle } from './capture.ts';

type CaptureMember = { userId: string; name: string; username: string };
export type CaptureBoard = { id: string; name: string; key: string };
type CaptureLabel = { id: string; name: string };

/** What the line is read against: the people, boards and labels this person may use, and their calendar. */
export type CaptureContext = {
  members: readonly CaptureMember[];
  boards: readonly CaptureBoard[];
  labels: readonly CaptureLabel[];
  now: Date;
  reading: DueReading;
};

/** What the person decided about pieces: those kept as text, and the one meant where a name matched several. */
export type CaptureDecisions = {
  asText: ReadonlySet<string>;
  picked: ReadonlyMap<string, string>;
};

export const NO_DECISIONS: CaptureDecisions = { asText: new Set(), picked: new Map() };

type Choice = { id: string; name: string };

/** One piece read from the line. `key` names it for a decision; `raw` is the words it was. */
type Named<K extends string> = { kind: K; key: string; raw: string; id: string; name: string };

export type CapturePiece =
  | Named<'assignee'>
  | Named<'board'>
  | Named<'label'>
  | { kind: 'priority'; key: string; raw: string; priority: IssuePriority }
  | { kind: 'due'; key: string; raw: string; dueOn: string }
  | { kind: 'choose'; key: string; raw: string; of: 'assignee' | 'board'; options: Choice[] };

export type CaptureRead = {
  title: string;
  priority: IssuePriority | null;
  assigneeId: string | null;
  projectId: string | null;
  labelIds: string[];
  dueOn: string | null;
  /** In the order typed, for the chips. */
  pieces: CapturePiece[];
};

/** The words that set a priority, each after a `!`. */
const PRIORITY_WORDS: Record<string, IssuePriority> = {
  urgent: 'URGENT',
  high: 'HIGH',
  medium: 'MEDIUM',
  med: 'MEDIUM',
  low: 'LOW',
};

const PREFIXES = '@+#!';
/** Punctuation after a piece, kept in the title: "Ask @ana, then ship". */
const TRAILING = /[.,;:?!)]+$/;
/** The most words a name, board or label may run to: "@Ana María López". */
const NAME_WORDS_MAX = 4;
/** The most words a due day may run to: "due on 30 de diciembre a las 17:00". */
const DUE_WORDS_MAX = 7;

/** Lower case, no accents, letters and digits only: how names are compared. */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

/** The whole numbers from `from` up to, not including, `to`. */
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

type Token = { text: string; literal: boolean };
type Claim = { from: number; to: number; tail: string; piece: CapturePiece };

/** The words as typed; `\@`, `\+`, `\#` and `\!` are literal, the backslash dropped. */
function tokenise(typed: string): Token[] {
  return (typed.match(/\S+/g) ?? []).map((text) =>
    text.length > 1 && text[0] === '\\' && PREFIXES.includes(text[1]!)
      ? { text: text.slice(1), literal: true }
      : { text, literal: false },
  );
}

const isPrefixed = (token: Token) =>
  !token.literal && token.text.length > 1 && PREFIXES.includes(token.text[0]!);

function splitTail(text: string): { core: string; tail: string } {
  const tail = TRAILING.exec(text)?.[0] ?? '';
  return { core: text.slice(0, text.length - tail.length), tail };
}

/** Who `words` (n of them) name: a handle first, then a full name, then a first name. */
function membersNamed(words: string, count: number, ctx: CaptureContext): Choice[] {
  const key = fold(words);
  if (!key) return [];
  const asChoice = (m: CaptureMember) => ({ id: m.userId, name: m.name });
  const handle = count === 1 ? ctx.members.filter((m) => fold(m.username) === key) : [];
  if (handle.length) return handle.map(asChoice);
  const full = ctx.members.filter((m) => fold(m.name) === key);
  if (full.length || count > 1) return full.map(asChoice);
  return ctx.members.filter((m) => fold(m.name.split(/\s+/)[0] ?? '') === key).map(asChoice);
}

/** The boards `words` name: by key first, then by name. */
function boardsNamed(words: string, count: number, ctx: CaptureContext): Choice[] {
  const key = fold(words);
  if (!key) return [];
  const asChoice = (b: CaptureBoard) => ({ id: b.id, name: b.name });
  const byKey = count === 1 ? ctx.boards.filter((b) => fold(b.key) === key) : [];
  if (byKey.length) return byKey.map(asChoice);
  return ctx.boards.filter((b) => fold(b.name) === key).map(asChoice);
}

/** The label `words` name; labels are unique by name, so at most one. */
function labelsNamed(words: string, _count: number, ctx: CaptureContext): Choice[] {
  const key = fold(words);
  const found = key ? ctx.labels.find((l) => fold(l.name) === key) : undefined;
  return found ? [{ id: found.id, name: found.name }] : [];
}

const FINDERS = { '@': membersNamed, '+': boardsNamed, '#': labelsNamed } as const;
const KINDS = { '@': 'assignee', '+': 'board', '#': 'label' } as const;

/** The piece a match makes: one found, a choice the person made, or a choice to make. */
function pieceOf(
  kind: 'assignee' | 'board' | 'label',
  raw: string,
  found: Choice[],
  decisions: CaptureDecisions,
): CapturePiece {
  const key = `${kind}:${fold(raw)}`;
  const chosen = found.find((choice) => choice.id === decisions.picked.get(key));
  // A label's name is unique, so a label is never a choice.
  const one = found.length === 1 || kind === 'label' ? found[0] : chosen;
  if (one) return { kind, key, raw, id: one.id, name: one.name };
  return { kind: 'choose', key, raw, of: kind === 'board' ? 'board' : 'assignee', options: found };
}

/** A name, board or label starting at `at`, as many words as it takes, the most first. */
function claimName(
  tokens: readonly Token[],
  at: number,
  ctx: CaptureContext,
  decisions: CaptureDecisions,
): Claim | null {
  const prefix = tokens[at]!.text[0] as keyof typeof FINDERS;
  for (let count = Math.min(NAME_WORDS_MAX, tokens.length - at); count >= 1; count--) {
    const run = tokens.slice(at, at + count);
    // Further words are plain words, with nothing between them.
    const joined = run.every((t, i) => i === 0 || (!t.literal && !isPrefixed(t)));
    const inner = run.slice(0, -1).every((t) => !TRAILING.test(t.text));
    if (!joined || !inner) continue;
    const { core, tail } = splitTail(run.map((t) => t.text).join(' '));
    const found = FINDERS[prefix](core.slice(1), count, ctx);
    if (!found.length) continue;
    const piece = pieceOf(KINDS[prefix], core, found, decisions);
    if (decisions.asText.has(piece.key)) return null;
    return { from: at, to: at + count, tail, piece };
  }
  return null;
}

function claimPriority(
  tokens: readonly Token[],
  at: number,
  decisions: CaptureDecisions,
): Claim | null {
  const { core, tail } = splitTail(tokens[at]!.text);
  const priority = PRIORITY_WORDS[core.slice(1).toLowerCase()];
  const key = `priority:${fold(core)}`;
  if (!priority || decisions.asText.has(key)) return null;
  const piece: CapturePiece = { kind: 'priority', key, raw: core, priority };
  return { from: at, to: at + 1, tail, piece } satisfies Claim;
}

/** Every prefixed piece, left to right. */
function claimPrefixed(tokens: readonly Token[], ctx: CaptureContext, decisions: CaptureDecisions) {
  const claims: Claim[] = [];
  for (let at = 0; at < tokens.length; at++) {
    if (!isPrefixed(tokens[at]!)) continue;
    const claim =
      tokens[at]!.text[0] === '!'
        ? claimPriority(tokens, at, decisions)
        : claimName(tokens, at, ctx, decisions);
    if (!claim) continue;
    claims.push(claim);
    at = claim.to - 1;
  }
  return claims;
}

/** The last of `items` that `test` passes, or undefined. */
function lastWhere<T>(items: readonly T[], test: (item: T) => boolean): T | undefined {
  for (let at = items.length - 1; at >= 0; at--) {
    if (test(items[at]!)) return items[at];
  }
  return undefined;
}

const groupOf = (piece: CapturePiece) => (piece.kind === 'choose' ? piece.of : piece.kind);

/**
 * One assignee and one board: the last typed. An earlier one stays text,
 * so it is never dropped unseen. Labels are each taken once, up to what an
 * issue carries; every priority goes, the last one counting (as it always has).
 */
function settle(claims: readonly Claim[]): Claim[] {
  const lastOf = (group: string) => lastWhere(claims, (c) => groupOf(c.piece) === group);
  const single = new Set([lastOf('assignee'), lastOf('board')]);
  const labelIds = new Set<string>();
  return claims.filter((claim) => {
    const group = groupOf(claim.piece);
    if (group === 'assignee' || group === 'board') return single.has(claim);
    if (claim.piece.kind !== 'label') return true;
    if (labelIds.has(claim.piece.id) || labelIds.size >= ISSUE_LABELS_MAX) return false;
    labelIds.add(claim.piece.id);
    return true;
  });
}

/**
 * A due day at the end of what is left, the longest reading first: only
 * there, so "Release 2.0 friday notes" keeps its Friday as words.
 */
function claimDue(
  tokens: readonly Token[],
  taken: ReadonlySet<number>,
  ctx: CaptureContext,
  decisions: CaptureDecisions,
): Claim | null {
  const last = lastWhere(range(0, tokens.length), (at) => !taken.has(at)) ?? -1;
  if (last < 0) return null;
  for (let from = Math.max(0, last - DUE_WORDS_MAX + 1); from <= last; from++) {
    const run = tokens.slice(from, last + 1);
    if (run.some((t, i) => t.literal || taken.has(from + i))) continue;
    const raw = splitTail(run.map((t) => t.text).join(' ')).core;
    const dueOn = readDueDay(raw, ctx.now, ctx.reading);
    const key = `due:${raw.toLowerCase()}`;
    if (!dueOn || decisions.asText.has(key)) continue;
    return { from, to: last + 1, tail: '', piece: { kind: 'due', key, raw, dueOn } };
  }
  return null;
}

/**
 * The title: the words no piece took, each piece's trailing punctuation
 * kept on the word before. A name still to choose stays in it until chosen.
 */
function titleOf(tokens: readonly Token[], claims: readonly Claim[]): string {
  const taking = claims.filter((c) => c.piece.kind !== 'choose');
  const line = tokens.reduce((words, token, at) => {
    const claim = taking.find((c) => at >= c.from && at < c.to);
    if (!claim) return words ? `${words} ${token.text}` : token.text;
    const ends = at === claim.to - 1 && claim.tail && words;
    return ends ? `${words}${claim.tail}` : words;
  }, '');
  return captureTitle(line);
}

/** No people, boards or labels known: only priorities and due days are read. */
const bareContext = (): CaptureContext => ({
  members: [],
  boards: [],
  labels: [],
  now: new Date(),
  reading: DUE_READING_DEFAULT,
});

/** What was typed in the sheet, read: the title, and each piece taken out of it. */
export function readCapture(
  typed: string,
  ctx: CaptureContext = bareContext(),
  decisions: CaptureDecisions = NO_DECISIONS,
): CaptureRead {
  const tokens = tokenise(typed);
  const prefixed = settle(claimPrefixed(tokens, ctx, decisions));
  const taken = new Set(prefixed.flatMap((c) => range(c.from, c.to)));
  const due = claimDue(tokens, taken, ctx, decisions);
  const claims = due ? [...prefixed, due] : prefixed;
  const pieces = [...claims].sort((a, b) => a.from - b.from).map((c) => c.piece);
  const found = <K extends CapturePiece['kind']>(kind: K) =>
    pieces.filter((p): p is Extract<CapturePiece, { kind: K }> => p.kind === kind);
  const priorities = found('priority');
  return {
    title: titleOf(tokens, claims),
    priority: priorities.at(-1)?.priority ?? null,
    assigneeId: found('assignee')[0]?.id ?? null,
    projectId: found('board')[0]?.id ?? null,
    labelIds: found('label').map((p) => p.id),
    dueOn: found('due')[0]?.dueOn ?? null,
    // One chip for priority: the one that counts.
    pieces: pieces.filter((p) => p.kind !== 'priority' || p === priorities.at(-1)),
  };
}

/**
 * A priority alone, as the board's own new card field reads it: `!high`
 * and the like taken out, every other word kept as typed.
 */
export function readPriority(typed: string): { title: string; priority: IssuePriority | null } {
  const tokens = tokenise(typed);
  const claims = claimPrefixed(tokens, bareContext(), NO_DECISIONS);
  const last = lastWhere(claims, (c) => c.piece.kind === 'priority')?.piece;
  return {
    title: titleOf(tokens, claims),
    priority: last?.kind === 'priority' ? last.priority : null,
  };
}

/** The decisions with this piece kept as title text from now on. */
export function keepAsText(decisions: CaptureDecisions, piece: CapturePiece): CaptureDecisions {
  return { ...decisions, asText: new Set([...decisions.asText, piece.key]) };
}

/** The decisions with `id` the one meant where this piece matched several. */
export function pickFor(
  decisions: CaptureDecisions,
  piece: CapturePiece,
  id: string,
): CaptureDecisions {
  return { ...decisions, picked: new Map([...decisions.picked, [piece.key, id]]) };
}
