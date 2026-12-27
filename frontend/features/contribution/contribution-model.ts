import type { ContributionCategory, contracts, ResponseOf } from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { PluralKey } from '../../lib/i18n/translate.ts';
import { documentHref, issueHref, messageHref, threadHref } from '../../lib/links.ts';

/**
 * The contribution page's words and links, pure so they are tested without
 * a browser (tests/contribution-page-model.test.ts).
 */

/** The periods a record can be read over, ending today. */
export const PERIODS = [
  { id: '7d', days: 7, label: 'contribution.period.7d' },
  { id: '30d', days: 30, label: 'contribution.period.30d' },
  { id: '90d', days: 90, label: 'contribution.period.90d' },
  { id: '365d', days: 365, label: 'contribution.period.365d' },
] as const satisfies readonly { id: string; days: number; label: MessageKey }[];
export type PeriodId = (typeof PERIODS)[number]['id'];

/** The whole UTC days a period covers, ending on `today` (`YYYY-MM-DD`). */
export function periodDates(id: PeriodId, today: string): { from: string; to: string } {
  const days = PERIODS.find((period) => period.id === id)?.days ?? 30;
  const start = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86_400_000);
  return { from: start.toISOString().slice(0, 10), to: today };
}

/** Today as a UTC day, which is how records count their days. */
export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/**
 * The categories in two groups: the work itself, and what keeps a team
 * moving, which gets as much room as the first.
 */
export const GROUPS: readonly { title: MessageKey; categories: readonly ContributionCategory[] }[] =
  [
    { title: 'contribution.group.work', categories: ['finished', 'filed', 'documents', 'time'] },
    {
      title: 'contribution.group.glue',
      categories: ['reviews', 'unblocked', 'answers', 'decisions', 'meetingNotes', 'meetings'],
    },
  ];

export const CATEGORY_TITLE: Record<ContributionCategory, MessageKey> = {
  finished: 'contribution.cat.finished',
  filed: 'contribution.cat.filed',
  reviews: 'contribution.cat.reviews',
  unblocked: 'contribution.cat.unblocked',
  documents: 'contribution.cat.documents',
  decisions: 'contribution.cat.decisions',
  answers: 'contribution.cat.answers',
  meetings: 'contribution.cat.meetings',
  meetingNotes: 'contribution.cat.meetingNotes',
  time: 'contribution.cat.time',
};

export const CATEGORY_HINT: Record<ContributionCategory, MessageKey> = {
  finished: 'contribution.hint.finished',
  filed: 'contribution.hint.filed',
  reviews: 'contribution.hint.reviews',
  unblocked: 'contribution.hint.unblocked',
  documents: 'contribution.hint.documents',
  decisions: 'contribution.hint.decisions',
  answers: 'contribution.hint.answers',
  meetings: 'contribution.hint.meetings',
  meetingNotes: 'contribution.hint.meetingNotes',
  time: 'contribution.hint.time',
};

/** The figure in words, from ten up: "12 issues finished", "said yes to 14 meetings". */
export const CATEGORY_COUNT: Record<ContributionCategory, PluralKey> = {
  finished: 'contribution.count.finished',
  filed: 'contribution.count.filed',
  reviews: 'contribution.count.reviews',
  unblocked: 'contribution.count.unblocked',
  documents: 'contribution.count.documents',
  decisions: 'contribution.count.decisions',
  answers: 'contribution.count.answers',
  meetings: 'contribution.count.meetings',
  meetingNotes: 'contribution.count.meetingNotes',
  time: 'contribution.count.time',
};

const KIND: Readonly<Record<string, MessageKey>> = {
  comment: 'contribution.kind.comment',
  moved: 'contribution.kind.moved',
  approved: 'contribution.kind.approved',
  thread: 'contribution.kind.thread',
  ask: 'contribution.kind.ask',
  'decision.proposed': 'contribution.kind.proposed',
  'decision.decided': 'contribution.kind.decided',
};

/** What kind of event it was, in words; null where the category says it already. */
export function kindLabel(kind: string | null): MessageKey | null {
  return kind ? (KIND[kind] ?? null) : null;
}

/** One contribution record, as the API gives it. */
type ContributionRecord = ResponseOf<(typeof contracts)['contribution.get']>;
export type RecordCategory = ContributionRecord['categories'][number];
export type RecordItem = RecordCategory['items'][number];
type Ref = RecordItem['ref'];

/** Where an event opens; null for one with no page of its own yet. */
export function refHref(workspaceId: string, ref: Ref): string | null {
  switch (ref.type) {
    case 'issue':
      return issueHref(workspaceId, ref.id);
    case 'document':
      return documentHref(workspaceId, ref.id);
    case 'meeting':
      return `/workspaces/${workspaceId}/meetings#meeting-${ref.id}`;
    case 'thread':
      return threadHref(workspaceId, ref.id);
    case 'ask':
      return messageHref(workspaceId, ref.channelId, ref.messageId);
    case 'decision':
      return null;
  }
}

/**
 * The day an event happened, short. Documents and time are known only to
 * the UTC day, so they are shown as that day wherever the reader is.
 */
export function itemDay(at: string | Date, category: ContributionCategory): string {
  const wholeDay = category === 'documents' || category === 'time';
  return dateFormat({
    day: 'numeric',
    month: 'short',
    ...(wholeDay ? { timeZone: 'UTC' } : {}),
  }).format(new Date(at));
}

/** A file name for a downloaded record: whose, and which days. */
export function exportFileName(name: string, from: string, to: string): string {
  const who =
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'record';
  return `robis-contribution-${who}-${from}-to-${to}.json`;
}

/** The stretch of the trail a downloaded record names. */
export type RecordRange = { fromSeq: number; toSeq: number; toHash: string };

/**
 * The range from a downloaded record's text: null when it is not a
 * record, `'empty'` when its period had nothing in the trail.
 */
export function rangeFromFile(text: string): RecordRange | 'empty' | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecordFile(parsed)) return null;
  const range = parsed.audit.range;
  if (range === null) return 'empty';
  const { fromSeq, toSeq, toHash } = range;
  const whole = (n: unknown): n is number => Number.isInteger(n) && (n as number) > 0;
  if (!whole(fromSeq) || !whole(toSeq) || typeof toHash !== 'string') return null;
  return { fromSeq, toSeq, toHash };
}

function isRecordFile(
  value: unknown,
): value is { audit: { range: Record<string, unknown> | null } } {
  if (typeof value !== 'object' || value === null) return false;
  const file = value as { format?: unknown; audit?: { range?: unknown } };
  return (
    file.format === 'robis-contribution' &&
    typeof file.audit === 'object' &&
    file.audit !== null &&
    (file.audit.range === null || typeof file.audit.range === 'object')
  );
}
