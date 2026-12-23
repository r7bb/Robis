'use client';

import { contracts, SNOOZE_PRESETS } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { call } from './api.ts';
import type { DeckAction } from './catch-up-deck.ts';

/** A card snoozed from the deck comes back tomorrow morning, the inbox's own second choice. */
const DECK_SNOOZE =
  SNOOZE_PRESETS.find((preset) => preset.label === 'Tomorrow') ?? SNOOZE_PRESETS[0]!;

/**
 * What the catch-up deck sends once a move can no longer be taken back:
 * each entry a card stands for marked read, or snoozed till tomorrow,
 * through the inbox's own routes. The list is asked again either way, so
 * anything that failed is back as it was, and `failed` says so.
 */
export function useDeckSending() {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const settled = () => queryClient.invalidateQueries({ queryKey: ['notifications'] });

  const read = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.read'], { params: { notificationId: id } }),
    onError: () => setFailed(true),
    onSettled: settled,
  });
  const snooze = useMutation({
    mutationFn: ({ id, until }: { id: string; until: Date }) =>
      call(contracts['notifications.snooze'], { params: { notificationId: id }, body: { until } }),
    onError: () => setFailed(true),
    onSettled: settled,
  });
  const markRead = read.mutate;
  const putOff = snooze.mutate;

  const send = useCallback(
    (ids: readonly string[], action: DeckAction) => {
      const until = DECK_SNOOZE.at(new Date());
      for (const id of ids) {
        if (action === 'done') markRead(id);
        else putOff({ id, until });
      }
    },
    [markRead, putOff],
  );

  return { send, failed };
}
