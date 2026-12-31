import {
  DECISION_SOURCE_KINDS,
  type DecisionDissentKind,
  type DecisionSourceKind,
  type DecisionState,
  isUuid,
} from '@robis/shared';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { messageHref } from '../../lib/links.ts';

/**
 * What the decision pages work out without React: the filters a list is
 * asked for, where a source leads, the words for a state, a verify result
 * and a source kind, and the source a new decision starts from.
 */

/** The list's filters as the page keeps them; empty strings mean any. */
export type DecisionFilters = {
  status: '' | DecisionState;
  projectId: string;
  ownerId: string;
  revisitDue: boolean;
  q: string;
};

export const NO_FILTERS: DecisionFilters = {
  status: '',
  projectId: '',
  ownerId: '',
  revisitDue: false,
  q: '',
};

/** The query string the list route takes for these filters, today being `today`. */
export function listQuery(filters: DecisionFilters, today: string) {
  const q = filters.q.trim();
  return {
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.projectId ? { projectId: filters.projectId } : {}),
    ...(filters.ownerId ? { ownerId: filters.ownerId } : {}),
    ...(filters.revisitDue ? { revisitBy: today } : {}),
    ...(q ? { q } : {}),
  };
}

/** Whether any filter narrows the list, so an empty one says why. */
export const isFiltered = (filters: DecisionFilters) =>
  filters.status !== '' ||
  filters.projectId !== '' ||
  filters.ownerId !== '' ||
  filters.revisitDue ||
  filters.q.trim() !== '';

export const STATE_WORDS: Record<DecisionState, MessageKey> = {
  proposed: 'decision.state.proposed',
  decided: 'decision.state.decided',
  superseded: 'decision.state.superseded',
  reversed: 'decision.state.reversed',
};

/**
 * A state's badge (UI review 3, finding 5): decided is the one that stands
 * out, filled with the accent; proposed is an outline, waiting; superseded
 * and reversed step back, muted, superseded struck through. The words
 * always show, so the state never rests on colour alone.
 */
export const STATE_TONES: Record<DecisionState, string> = {
  proposed: 'bg-transparent text-content ring-content/35',
  decided: 'bg-accent text-accent-contrast ring-accent',
  superseded: 'bg-content/5 text-muted ring-line line-through decoration-muted/60',
  reversed: 'bg-content/5 text-muted ring-line',
};

/** Each kind of dissent, named, and the words it starts from. */
export const DISSENT_WORDS: Record<DecisionDissentKind, { name: MessageKey; hint: MessageKey }> = {
  objection: { name: 'decision.dissent.objection', hint: 'decision.dissent.objectionHint' },
  concern: { name: 'decision.dissent.concern', hint: 'decision.dissent.concernHint' },
};

/**
 * Where a decision's dissent sits on its page: first, under its title,
 * once there is any, as it is the first thing to read when the decision
 * is looked at again; with none yet, only the quiet way to add some, among
 * the decision's actions. Nothing at all when there is none to read and
 * the reader may not add any.
 */
export function dissentPlacement(count: number, mayDissent: boolean): 'first' | 'actions' | null {
  if (count > 0) return 'first';
  return mayDissent ? 'actions' : null;
}

export const CONFIDENCE_WORDS: Record<'low' | 'medium' | 'high', MessageKey> = {
  low: 'decision.confidence.low',
  medium: 'decision.confidence.medium',
  high: 'decision.confidence.high',
};

/** A source kind as a noun, for "From a message" and for one hidden from the reader. */
export const SOURCE_WORDS: Record<DecisionSourceKind, MessageKey> = {
  message: 'decision.source.message',
  thread: 'decision.source.thread',
  reply: 'decision.source.reply',
  meeting: 'decision.source.meeting',
  issue: 'decision.source.issue',
  document: 'decision.source.document',
  comment: 'decision.source.comment',
  resolution: 'decision.source.resolution',
};

/** What a hidden source says in place of itself. */
export const HIDDEN_WORDS: Record<DecisionSourceKind, MessageKey> = {
  message: 'decision.hidden.message',
  thread: 'decision.hidden.thread',
  reply: 'decision.hidden.thread',
  meeting: 'decision.hidden.meeting',
  issue: 'decision.hidden.issue',
  document: 'decision.hidden.document',
  comment: 'decision.hidden.issue',
  resolution: 'decision.hidden.resolution',
};

export type VerifyState = 'proposed' | 'intact' | 'changed' | 'event_altered' | 'event_missing';

/** How the check of a decision's words reads, and whether it is a warning. */
export function verifyWords(state: VerifyState): { key: MessageKey; warn: boolean } | null {
  switch (state) {
    case 'proposed':
      return null;
    case 'intact':
      return { key: 'decision.verify.intact', warn: false };
    case 'changed':
      return { key: 'decision.verify.changed', warn: true };
    case 'event_altered':
      return { key: 'decision.verify.eventAltered', warn: true };
    case 'event_missing':
      return { key: 'decision.verify.eventMissing', warn: true };
  }
}

/** A source as the reader sees it: only a shown one has a place to go. */
type ShownSource = {
  kind: DecisionSourceKind;
  state: 'shown' | 'hidden' | 'gone';
  refId: string | null;
  channelId: string | null;
  threadId: string | null;
  issueId: string | null;
  projectId: string | null;
};

/** Where a shown source leads in the app, or null for one that cannot be opened. */
export function sourceHref(workspaceId: string, source: ShownSource): string | null {
  if (source.state !== 'shown' || !source.refId) return null;
  const base = `/workspaces/${workspaceId}`;
  switch (source.kind) {
    case 'message':
      return source.channelId ? messageHref(workspaceId, source.channelId, source.refId) : null;
    case 'thread':
      return `${base}/spaces/threads/${source.refId}`;
    case 'reply':
      return source.threadId
        ? `${base}/spaces/threads/${source.threadId}#reply-${source.refId}`
        : null;
    case 'meeting':
      return `${base}/meetings#meeting-${source.refId}`;
    case 'issue':
      return `${base}/issues/${source.refId}`;
    case 'comment':
      return source.issueId ? `${base}/issues/${source.issueId}#comment-${source.refId}` : null;
    case 'document':
      return `${base}/documents/${source.refId}`;
    case 'resolution':
      return `${base}/seats/resolutions#resolution-${source.refId}`;
  }
}

/**
 * The source a new decision starts from, read from the page's `from`
 * parameter (`message:<id>`), or null for none or one that does not read.
 */
export function sourceFromParam(
  value: string | null,
): { kind: DecisionSourceKind; refId: string } | null {
  if (!value) return null;
  const [kind, refId] = value.split(':');
  if (!kind || !refId || !isUuid(refId)) return null;
  return (DECISION_SOURCE_KINDS as readonly string[]).includes(kind)
    ? { kind: kind as DecisionSourceKind, refId }
    : null;
}

/** The page a new decision is started on, from this source if one. */
export function newDecisionHref(
  workspaceId: string,
  from?: { kind: DecisionSourceKind; refId: string },
): string {
  const base = `/workspaces/${workspaceId}/decisions/new`;
  return from ? `${base}?from=${from.kind}:${from.refId}` : base;
}

export const decisionHref = (workspaceId: string, decisionId: string) =>
  `/workspaces/${workspaceId}/decisions/${decisionId}`;

/** An option being written in the form. */
export type OptionDraft = { label: string; chosen: boolean; reason: string };

/** Options as the route takes them: those with words, trimmed, a blank reason left out. */
export function optionsToSend(options: readonly OptionDraft[]) {
  return options
    .map((option) => ({
      label: option.label.trim(),
      chosen: option.chosen,
      reason: option.reason.trim() || null,
    }))
    .filter((option) => option.label.length > 0);
}

/** Whether a revisit day has come for a decision still standing, today being `today`. */
export const revisitIsDue = (revisitOn: string | null, today: string) =>
  revisitOn !== null && revisitOn <= today;

/**
 * Whether Home shows the Decisions to revisit card: once you own a decided
 * decision with a revisit day, or when the list could not be had; never
 * empty. Edit home still lists the card either way.
 */
export function revisitCardShown(list: {
  isPending: boolean;
  isError: boolean;
  count: number;
}): boolean {
  if (list.isError) return true;
  return !list.isPending && list.count > 0;
}
