'use client';

import {
  type BodyOf,
  contracts,
  type MotionMethod,
  type MotionTotals,
  type MotionVote,
  type QuorumRule,
  type ResponseOf,
} from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';
import { decisionsKey } from '../../decisions/use-decisions.ts';

export type Board = ResponseOf<(typeof contracts)['motions.list']>;
export type Motion = Board['motions'][number];

/**
 * A meeting's motions, under the key the realtime `motions.changed` makes
 * stale (`lib/realtime-events.ts`), so a vote cast in the room shows on
 * every open page.
 */
const motionsKey = (workspaceId: string, meetingId: string) =>
  ['motions', workspaceId, meetingId] as const;

export function useMotions(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: motionsKey(workspaceId, meetingId),
    queryFn: () => call(contracts['motions.list'], { params: { workspaceId, meetingId } }),
  });
}

/** One step on a motion or the meeting, as the API names it. */
export type MotionStep =
  | {
      kind: 'move';
      /** The motion's words; none for a motion about minutes, whose words Robis writes. */
      text?: string;
      parentMotionId?: string;
      /** A motion to approve or correct minutes of an earlier meeting (O5). */
      minutes?: BodyOf<(typeof contracts)['motions.create']>['minutes'];
    }
  | { kind: 'second'; motionId: string }
  | { kind: 'debate'; motionId: string }
  | { kind: 'openVote'; motionId: string; method: MotionMethod }
  | { kind: 'cast'; motionId: string; vote: MotionVote }
  | { kind: 'declare'; motionId: string; note: string }
  | { kind: 'close'; motionId: string; totals?: MotionTotals }
  | { kind: 'void'; motionId: string }
  | { kind: 'withdraw'; motionId: string }
  | { kind: 'presence'; userId: string; present: boolean }
  /** A vote cast for a seat whose proxy the viewer holds here. */
  | { kind: 'proxyVote'; motionId: string; seatId: string; vote: MotionVote }
  | {
      kind: 'appointProxy' | 'changeProxy';
      seatId: string;
      proxyUserId: string;
      instructions: string;
    }
  | { kind: 'revokeProxy'; seatId: string };

type Seat = Pick<BodyOf<(typeof contracts)['motions.second']>, 'seatId'>;

function send(workspaceId: string, meetingId: string, step: MotionStep, seat: Seat) {
  const at = { workspaceId };
  switch (step.kind) {
    case 'move':
      return call(contracts['motions.create'], {
        params: { workspaceId, meetingId },
        body: {
          ...(step.text !== undefined ? { text: step.text } : {}),
          parentMotionId: step.parentMotionId,
          ...(step.minutes ? { minutes: step.minutes } : {}),
          ...seat,
        },
      });
    case 'second':
      return call(contracts['motions.second'], {
        params: { ...at, motionId: step.motionId },
        body: seat,
      });
    case 'debate':
      return call(contracts['motions.debate'], { params: { ...at, motionId: step.motionId } });
    case 'openVote':
      return call(contracts['motions.openVote'], {
        params: { ...at, motionId: step.motionId },
        body: { method: step.method },
      });
    case 'cast':
      return call(contracts['motions.cast'], {
        params: { ...at, motionId: step.motionId },
        body: { vote: step.vote, ...seat },
      });
    case 'declare':
      return call(contracts['motions.declareInterest'], {
        params: { ...at, motionId: step.motionId },
        body: { note: step.note, ...seat },
      });
    case 'close':
      return call(contracts['motions.close'], {
        params: { ...at, motionId: step.motionId },
        body: step.totals ? { totals: step.totals } : {},
      });
    case 'void':
      return call(contracts['motions.void'], { params: { ...at, motionId: step.motionId } });
    case 'withdraw':
      return call(contracts['motions.withdraw'], { params: { ...at, motionId: step.motionId } });
    case 'presence':
      return call(contracts['motions.attendance'], {
        params: { workspaceId, meetingId },
        body: { userId: step.userId, present: step.present },
      });
    default:
      return sendProxy(workspaceId, meetingId, step);
  }
}

type ProxyStep = Extract<
  MotionStep,
  { kind: 'proxyVote' | 'appointProxy' | 'changeProxy' | 'revokeProxy' }
>;

/** A proxy step: a vote by proxy, or naming, changing or revoking one. */
function sendProxy(workspaceId: string, meetingId: string, step: ProxyStep) {
  switch (step.kind) {
    case 'proxyVote':
      return call(contracts['motions.castByProxy'], {
        params: { workspaceId, motionId: step.motionId },
        body: { seatId: step.seatId, vote: step.vote },
      });
    case 'appointProxy':
      return call(contracts['motions.proxyAppoint'], {
        params: { workspaceId, meetingId },
        body: {
          seatId: step.seatId,
          proxyUserId: step.proxyUserId,
          instructions: step.instructions,
        },
      });
    case 'changeProxy':
      return call(contracts['motions.proxyChange'], {
        params: { workspaceId, meetingId, seatId: step.seatId },
        body: { proxyUserId: step.proxyUserId, instructions: step.instructions },
      });
    case 'revokeProxy':
      return call(contracts['motions.proxyRevoke'], {
        params: { workspaceId, meetingId, seatId: step.seatId },
      });
  }
}

/**
 * Take a step: the answer is the meeting's motions as they now stand, put
 * straight in the cache. A motion adopted made a decision, so the
 * decisions read again too.
 */
export function useMotionStep(workspaceId: string, meetingId: string, seatId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (step: MotionStep) => send(workspaceId, meetingId, step, seatId ? { seatId } : {}),
    onSuccess: async (board, step) => {
      queryClient.setQueryData(motionsKey(workspaceId, meetingId), board);
      if (step.kind === 'close') {
        await queryClient.invalidateQueries({ queryKey: decisionsKey(workspaceId) });
        // A motion on minutes, adopted, approved or corrected them (O5).
        await queryClient.invalidateQueries({ queryKey: ['minutes', workspaceId] });
      }
    },
  });
}

/** Set the workspace's quorum rule (admins); every meeting's motions read again. */
export function useSetQuorumRule(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (rule: QuorumRule) =>
      call(contracts['motions.quorumRule'], { params: { workspaceId }, body: { rule } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['motions', workspaceId] }),
  });
}

/**
 * Open self check-in, or open it again for a new code: the chair's. The
 * code comes back this once, beside the board, for the screen to show; the
 * server keeps only a hash of it, so it is never read back.
 */
export function useOpenCheckIn(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      call(contracts['motions.checkInOpen'], { params: { workspaceId, meetingId } }),
    onSuccess: ({ board }) => queryClient.setQueryData(motionsKey(workspaceId, meetingId), board),
  });
}

/** Close self check-in (the chair's), or check yourself in with the room's code. */
export function useCheckInStep(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  const params = { workspaceId, meetingId };
  return useMutation({
    mutationFn: (step: { kind: 'close' } | { kind: 'checkIn'; code: string }) =>
      step.kind === 'close'
        ? call(contracts['motions.checkInClose'], { params })
        : call(contracts['motions.checkIn'], { params, body: { code: step.code } }),
    onSuccess: (board) => queryClient.setQueryData(motionsKey(workspaceId, meetingId), board),
  });
}
