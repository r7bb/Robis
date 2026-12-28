import {
  CHECKIN_ANSWERS,
  CHECKIN_BLOCKED_MAX,
  CHECKIN_DID_MAX,
  CHECKIN_EVERY_WEEKS_DEFAULT,
  CHECKIN_NOTE_MAX,
  type CheckinAnswer,
  type ContributionCategory,
} from '@robis/shared';

/**
 * Team check ins on screen (D2, D3), with no React: query keys, what an
 * answer starts from (your own contribution record), the half-written
 * answer kept on the device, and who you rate.
 */

export const checkinKeys = {
  round: (workspaceId: string) => ['checkins', workspaceId, 'round'] as const,
  results: (workspaceId: string) => ['checkins', workspaceId, 'results'] as const,
  pending: (roundId: string) => ['checkins', 'pending', roundId] as const,
  settings: (workspaceId: string) => ['checkins', workspaceId, 'settings'] as const,
};

/** A workspace's check in schedule, as its settings give and take it. */
export type CheckinSettings = { everyWeeks: number | null; weekday: number; timeZone: string };

/**
 * The schedule turning check ins on sets: every few weeks, on the weekday
 * kept, on the clock of the browser that turned them on.
 */
export function turnOnSettings(kept: CheckinSettings, zone: string): CheckinSettings {
  return { everyWeeks: CHECKIN_EVERY_WEEKS_DEFAULT, weekday: kept.weekday, timeZone: zone };
}

/** The box a round's half-written answer is kept under, as other drafts are. */
export function checkinDraftBox(roundId: string): string {
  return `checkin:${roundId}`;
}

/** A teammate's rating as it is being written: no answer yet until one is picked. */
export type DraftRating = { answer: CheckinAnswer | null; note: string };

/** An answer as it is being written. */
export type CheckinDraft = {
  did: string;
  blockedBy: string;
  ratings: Readonly<Record<string, DraftRating>>;
  /**
   * Your answer to the same question about yourself, kept apart from the
   * ratings; null for none. Left out when not known (a draft or queued
   * answer from before there was one): sent that way, what is stored stays.
   */
  selfAnswer?: CheckinAnswer | null;
};

export type CheckinAnswerBody = {
  did: string;
  blockedBy: string;
  ratings: { rateeId: string; answer: CheckinAnswer; note: string | null }[];
  /** Absent on an answer queued before there was one. */
  selfAnswer?: CheckinAnswer | null;
};

export const EMPTY_DRAFT: CheckinDraft = { did: '', blockedBy: '', ratings: {}, selfAnswer: null };

/** Your own answer as a field to spread in: none when it is not known, so it is left out. */
function selfAnswerOf(selfAnswer: CheckinAnswer | null | undefined) {
  return selfAnswer === undefined ? {} : { selfAnswer };
}

/** A draft from an answer already sent (or waiting to send). */
export function draftFromAnswer(answer: CheckinAnswerBody): CheckinDraft {
  return {
    did: answer.did,
    blockedBy: answer.blockedBy,
    ...selfAnswerOf(answer.selfAnswer),
    ratings: Object.fromEntries(
      answer.ratings.map((rating) => [
        rating.rateeId,
        { answer: rating.answer, note: rating.note ?? '' },
      ]),
    ),
  };
}

/**
 * What is sent: the words as written, and a rating for each teammate who
 * has an answer picked, among those still in the team.
 */
export function answerFromDraft(
  draft: CheckinDraft,
  teammates: readonly { userId: string }[],
): CheckinAnswerBody {
  return {
    did: draft.did.slice(0, CHECKIN_DID_MAX),
    blockedBy: draft.blockedBy.slice(0, CHECKIN_BLOCKED_MAX),
    ...selfAnswerOf(draft.selfAnswer),
    ratings: teammates.flatMap(({ userId }) => {
      const rating = draft.ratings[userId];
      if (!rating?.answer) return [];
      const note = rating.note.trim().slice(0, CHECKIN_NOTE_MAX);
      return [{ rateeId: userId, answer: rating.answer, note: note || null }];
    }),
  };
}

/** The draft with one teammate's rating changed. */
export function withRating(
  draft: CheckinDraft,
  rateeId: string,
  change: Partial<DraftRating>,
): CheckinDraft {
  const current = draft.ratings[rateeId] ?? { answer: null, note: '' };
  return { ...draft, ratings: { ...draft.ratings, [rateeId]: { ...current, ...change } } };
}

/** A draft as the text kept on the device. */
export function draftText(draft: CheckinDraft): string {
  return JSON.stringify(draft);
}

const isAnswer = (value: unknown): value is CheckinAnswer =>
  typeof value === 'string' && (CHECKIN_ANSWERS as readonly string[]).includes(value);

/** A draft's ratings read back, each answer checked; null when they are not a map of them. */
function readRatings(ratings: unknown): Record<string, DraftRating> | null {
  if (typeof ratings !== 'object' || ratings === null || Array.isArray(ratings)) return null;
  const kept: Record<string, DraftRating> = {};
  for (const [rateeId, value] of Object.entries(ratings as Record<string, unknown>)) {
    if (typeof value !== 'object' || value === null) continue;
    const { answer, note } = value as Record<string, unknown>;
    kept[rateeId] = {
      answer: isAnswer(answer) ? answer : null,
      note: typeof note === 'string' ? note : '',
    };
  }
  return kept;
}

/** A kept draft read back, or null when it is not one (an older shape, or damaged). */
export function readDraft(text: string): CheckinDraft | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null) return null;
  const { did, blockedBy, ratings, selfAnswer } = raw as Record<string, unknown>;
  if (typeof did !== 'string' || typeof blockedBy !== 'string') return null;
  const kept = readRatings(ratings);
  if (!kept) return null;
  // Null or an answer is kept as it was; anything else (an older shape, damage) is left out.
  const self = selfAnswer === null || isAnswer(selfAnswer) ? { selfAnswer } : {};
  return { did, blockedBy, ratings: kept, ...self };
}

type Member = { userId: string; name: string; kind: string; role: string };

/** Who you rate: the people in the team (not guests, not agents) other than you, by name. */
export function teammatesFrom<T extends Member>(members: readonly T[], me: string | null): T[] {
  return members
    .filter((member) => member.kind === 'human' && member.role !== 'GUEST' && member.userId !== me)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The categories an answer is started from, in the order the lines go. */
const PREFILL_ORDER: readonly ContributionCategory[] = [
  'finished',
  'filed',
  'reviews',
  'unblocked',
  'documents',
  'decisions',
  'meetingNotes',
  'answers',
  'meetings',
  'time',
];

/** Things named on one line before the rest are counted. */
const NAMED_MAX = 4;

type RecordItem = {
  ref:
    | { type: 'issue'; key: string; title: string }
    | { type: 'document' | 'meeting' | 'thread'; title: string }
    | { type: 'decision'; title: string | null }
    | { type: 'ask' };
  minutes: number | null;
};
type RecordCategory = {
  category: ContributionCategory;
  count: number | null;
  items: readonly RecordItem[];
  total: { minutes: number } | null;
};

/** One line of the answer as it starts: a category, how many, and the first few named. */
export type PrefillLine = {
  category: ContributionCategory;
  count: number;
  names: string[];
  /** How many more there are beyond those named. */
  more: number;
  /** Time logged, in minutes, for the time line. */
  minutes: number;
};

function nameOf(ref: RecordItem['ref']): string | null {
  if (ref.type === 'issue') return `${ref.key} ${ref.title}`;
  if (ref.type === 'ask') return null;
  return ref.title;
}

/**
 * What you did, from your own contribution record over the round's
 * stretch: a line for each category with anything in it, naming the first
 * few things. Only a start: the words are yours to change.
 */
export function prefillLines(categories: readonly RecordCategory[]): PrefillLine[] {
  return PREFILL_ORDER.flatMap((name) => {
    const entry = categories.find((category) => category.category === name);
    if (!entry) return [];
    const count = entry.count ?? entry.items.length;
    if (count === 0) return [];
    const names = [
      ...new Set(entry.items.map((item) => nameOf(item.ref)).filter((n): n is string => !!n)),
    ];
    const minutes =
      entry.total?.minutes ?? entry.items.reduce((sum, item) => sum + (item.minutes ?? 0), 0);
    return [
      {
        category: name,
        count,
        names: names.slice(0, NAMED_MAX),
        more: Math.max(0, count - Math.min(names.length, NAMED_MAX)),
        minutes,
      },
    ];
  });
}

/** Hours from minutes, to a half hour, for the time line. */
export function hoursOf(minutes: number): number {
  return Math.round(minutes / 30) / 2;
}

/** A change in a count as a reader sees it: "+2", "−1", or none for no change. */
export function movedText(change: number): string | null {
  if (change === 0) return null;
  return change > 0 ? `+${change}` : `−${Math.abs(change)}`;
}
