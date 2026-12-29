import type { DecisionState } from '@robis/shared';
import { exactRewindParam, REWIND_PARAM } from '../rewind/rewind-model.ts';

/**
 * A decision's timeline (Rewind, R6), the parts with no screen: its states
 * in order, each with when and by whom, and the link to its board as it
 * was the moment it was decided.
 */

/** One entry of the decision's audit trail, as its page is sent it. */
type HistoryEntry = {
  seq: number;
  eventType: string;
  at: string;
  actorName: string | null;
};

/** What the timeline reads of the decision itself, where the trail shown does not reach. */
type DecisionFacts = {
  status: DecisionState;
  createdAt: string;
  proposedByName: string | null;
  decidedAt: string | null;
  decidedByName: string | null;
};

/**
 * One state the decision was in: when it began and who did it. `who` is
 * null when that is not known; its `name` is null for a former member.
 */
export type TimelineStep = {
  state: DecisionState;
  at: string | null;
  who: { name: string | null } | null;
};

/** The audit event that starts each state. */
const STATE_EVENTS: Record<string, DecisionState> = {
  'decision.proposed': 'proposed',
  'decision.decided': 'decided',
  'decision.superseded': 'superseded',
  'decision.reversed': 'reversed',
};

/** The latest event of each state, as the trail holds it. */
function stepsFromTrail(history: readonly HistoryEntry[]): Map<DecisionState, TimelineStep> {
  const steps = new Map<DecisionState, TimelineStep>();
  for (const entry of history) {
    const state = Object.hasOwn(STATE_EVENTS, entry.eventType)
      ? STATE_EVENTS[entry.eventType]
      : undefined;
    if (state) steps.set(state, { state, at: entry.at, who: { name: entry.actorName } });
  }
  return steps;
}

/**
 * Proposed, then decided, then superseded or reversed, as far as it went:
 * each from its audit event, or from the decision itself when the trail
 * shown does not reach it (its first hundred entries). A replacement past
 * what is shown is told by its state alone, with no when or who.
 */
export function decisionTimeline({
  decision,
  history,
}: {
  decision: DecisionFacts;
  history: readonly HistoryEntry[];
}): TimelineStep[] {
  const trail = stepsFromTrail(history);
  const steps: TimelineStep[] = [
    trail.get('proposed') ?? {
      state: 'proposed',
      at: decision.createdAt,
      who: { name: decision.proposedByName },
    },
  ];
  if (decision.status === 'proposed') return steps;
  steps.push(
    trail.get('decided') ?? {
      state: 'decided',
      at: decision.decidedAt,
      who: decision.decidedAt ? { name: decision.decidedByName } : null,
    },
  );
  if (decision.status === 'decided') return steps;
  steps.push(trail.get(decision.status) ?? { state: decision.status, at: null, who: null });
  return steps;
}

/** The trail's other entries (sources added, concerns recorded and the like), in order. */
export function otherHistory<E extends HistoryEntry>(history: readonly E[]): E[] {
  return history.filter((entry) => !Object.hasOwn(STATE_EVENTS, entry.eventType));
}

/**
 * The board rewound to the moment the decision was decided, as a link that
 * can be pasted into chat: the moment in the address, to the millisecond,
 * so the board has the decision in it and nothing after.
 */
export function boardWhenDecidedHref(
  workspaceId: string,
  moment: { projectId: string; at: string },
): string {
  const at = exactRewindParam(new Date(moment.at));
  return `/workspaces/${workspaceId}/projects/${moment.projectId}?${REWIND_PARAM}=${at}`;
}
