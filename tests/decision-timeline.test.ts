import { describe, expect, test } from 'bun:test';
import {
  boardWhenDecidedHref,
  decisionTimeline,
  otherHistory,
} from '@robis/web/features/decisions/decision-timeline.ts';
import { parseRewindAt, REWIND_PARAM } from '@robis/web/features/rewind/rewind-model.ts';

/**
 * A decision's timeline (R6): its states in order, each with when and who,
 * from its audit trail, and from the decision itself where the trail shown
 * does not reach; and the link to its board at the moment it was decided.
 */

type Entry = {
  seq: number;
  eventType: string;
  at: string;
  actorId: string | null;
  actorName: string | null;
};

const entry = (seq: number, eventType: string, at: string, actorName: string | null): Entry => ({
  seq,
  eventType,
  at,
  actorId: actorName ? `id-${actorName}` : null,
  actorName,
});

const decision = {
  status: 'decided' as const,
  createdAt: '2026-12-01T09:00:00.000Z',
  proposedByName: 'Ana',
  decidedAt: '2026-12-02T10:00:00.000Z',
  decidedByName: 'Bo',
};

describe('the timeline of states', () => {
  test('proposed, then decided, from the trail, with who and when', () => {
    const history = [
      entry(4, 'decision.proposed', '2026-12-01T09:00:00.010Z', 'Ana'),
      entry(5, 'decision.source_added', '2026-12-01T09:05:00.000Z', 'Ana'),
      entry(9, 'decision.decided', '2026-12-02T10:00:00.020Z', 'Bo'),
    ];
    expect(decisionTimeline({ decision, history })).toEqual([
      { state: 'proposed', at: '2026-12-01T09:00:00.010Z', who: { name: 'Ana' } },
      { state: 'decided', at: '2026-12-02T10:00:00.020Z', who: { name: 'Bo' } },
    ]);
  });

  test('superseded and reversed close it, as the trail has them', () => {
    const superseded = decisionTimeline({
      decision: { ...decision, status: 'superseded' },
      history: [
        entry(1, 'decision.proposed', '2026-12-01T09:00:00Z', 'Ana'),
        entry(2, 'decision.decided', '2026-12-02T10:00:00Z', 'Bo'),
        entry(7, 'decision.superseded', '2026-12-09T08:00:00Z', 'Cy'),
      ],
    });
    expect(superseded.map((step) => step.state)).toEqual(['proposed', 'decided', 'superseded']);
    expect(superseded.at(-1)).toEqual({
      state: 'superseded',
      at: '2026-12-09T08:00:00Z',
      who: { name: 'Cy' },
    });
    const reversed = decisionTimeline({
      decision: { ...decision, status: 'reversed' },
      history: [entry(7, 'decision.reversed', '2026-12-09T08:00:00Z', 'Cy')],
    });
    expect(reversed.map((step) => step.state)).toEqual(['proposed', 'decided', 'reversed']);
  });

  test('a step the shown trail does not reach is told from the decision itself', () => {
    expect(decisionTimeline({ decision, history: [] })).toEqual([
      { state: 'proposed', at: '2026-12-01T09:00:00.000Z', who: { name: 'Ana' } },
      { state: 'decided', at: '2026-12-02T10:00:00.000Z', who: { name: 'Bo' } },
    ]);
    // Replaced, with the event past what is shown: the state, with no when or who.
    expect(
      decisionTimeline({ decision: { ...decision, status: 'superseded' }, history: [] }).at(-1),
    ).toEqual({ state: 'superseded', at: null, who: null });
  });

  test('a proposed decision has one step; a former member is still a someone', () => {
    const proposed = decisionTimeline({
      decision: { ...decision, status: 'proposed', decidedAt: null, decidedByName: null },
      history: [entry(1, 'decision.proposed', '2026-12-01T09:00:00Z', null)],
    });
    expect(proposed).toEqual([
      { state: 'proposed', at: '2026-12-01T09:00:00Z', who: { name: null } },
    ]);
  });

  test('everything else the trail holds stays in the history below, in order', () => {
    const history = [
      entry(4, 'decision.proposed', '2026-12-01T09:00:00Z', 'Ana'),
      entry(5, 'decision.source_added', '2026-12-01T09:05:00Z', 'Ana'),
      entry(6, 'decision.dissent_added', '2026-12-01T10:00:00Z', 'Cy'),
      entry(9, 'decision.decided', '2026-12-02T10:00:00Z', 'Bo'),
    ];
    expect(otherHistory(history).map((e) => e.seq)).toEqual([5, 6]);
  });
});

describe('the board when it was decided', () => {
  test('links the board with the moment in the address, to the millisecond', () => {
    const href = boardWhenDecidedHref('w1', {
      projectId: 'p1',
      at: '2026-12-02T10:00:00.020Z',
    });
    expect(href).toBe('/workspaces/w1/projects/p1?at=2026-12-02T10:00:00.020Z');
    const moment = new URL(href, 'https://robis.test').searchParams.get(REWIND_PARAM);
    expect(parseRewindAt(moment)?.toISOString()).toBe('2026-12-02T10:00:00.020Z');
  });

  test('a moment on the second is written as the board writes it', () => {
    expect(boardWhenDecidedHref('w1', { projectId: 'p1', at: '2026-12-02T10:00:00.000Z' })).toBe(
      '/workspaces/w1/projects/p1?at=2026-12-02T10:00:00Z',
    );
  });
});
