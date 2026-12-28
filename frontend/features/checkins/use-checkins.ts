'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { call } from '../../lib/api.ts';
import { remembered } from '../../lib/remembered.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { type CheckinAnswerBody, checkinKeys } from './checkin-model.ts';

/** How often to try again while an answer waits for the network. */
const RETRY_MS = 5_000;

/** The round open now and your answer to it, kept on the device to open offline. */
export function useCheckinRound(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: checkinKeys.round(workspaceId),
    enabled,
    queryFn: remembered(`checkins:${workspaceId}`, () =>
      call(contracts['checkins.get'], { params: { workspaceId } }),
    ),
  });
}

/** Your own results from the last round that is over. */
export function useCheckinResults(workspaceId: string) {
  return useQuery({
    queryKey: checkinKeys.results(workspaceId),
    queryFn: () => call(contracts['checkins.results'], { params: { workspaceId } }),
  });
}

/**
 * Saying rater practice is done here: only that, never the practice
 * answers. The round's data carries it, so that is read again after.
 */
export function useFinishPractice(workspaceId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => call(contracts['checkins.practised'], { params: { workspaceId }, body: {} }),
    onSuccess: () => client.invalidateQueries({ queryKey: checkinKeys.round(workspaceId) }),
  });
}

/** What was refused when an answer was sent: a round that closed meanwhile, say. */
type Refusal = string | null;

/**
 * Sending an answer: queued on the device first, like a comment, and sent
 * now or when the network is back, exactly once (the queued id is the
 * Idempotency-Key). A newer answer to the same round replaces one still
 * waiting.
 */
export function useSendCheckin(workspaceId: string, roundId: string | null) {
  const client = useQueryClient();
  const [refused, setRefused] = useState<Refusal>(null);
  const pending = useQuery({
    queryKey: checkinKeys.pending(roundId ?? 'none'),
    enabled: roundId !== null,
    queryFn: () => (roundId ? getSyncEngine().pendingCheckinAnswer(roundId) : null),
  });

  const sync = useCallback(async () => {
    if (!roundId) return;
    const engine = getSyncEngine();
    const result = await engine.flush().catch(() => null);
    // A drain already under way may have listed the queue before this
    // answer joined it; one more pass sends it now rather than later.
    if (await engine.pendingCheckinAnswer(roundId)) await engine.flush().catch(() => null);
    const mine = result?.refused.find((entry) => entry.kind === 'checkin.answer');
    if (mine) setRefused(mine.message);
    await client.invalidateQueries({ queryKey: checkinKeys.pending(roundId) });
    await client.invalidateQueries({ queryKey: checkinKeys.round(workspaceId) });
  }, [client, workspaceId, roundId]);

  const waiting = pending.data != null;
  useEffect(() => {
    const back = () => void sync();
    window.addEventListener('online', back);
    // Tried whatever the browser says about its network, which can be wrong
    // either way; a try with none fails fast and waits for the next.
    const timer = waiting ? setInterval(() => void sync(), RETRY_MS) : null;
    return () => {
      window.removeEventListener('online', back);
      if (timer) clearInterval(timer);
    };
  }, [sync, waiting]);

  const send = useCallback(
    async (answer: CheckinAnswerBody) => {
      if (!roundId) return;
      setRefused(null);
      await getSyncEngine().queueCheckinAnswer(workspaceId, roundId, answer);
      await client.invalidateQueries({ queryKey: checkinKeys.pending(roundId) });
      await sync();
    },
    [client, workspaceId, roundId, sync],
  );

  return { pending: pending.data ?? null, refused, send };
}
