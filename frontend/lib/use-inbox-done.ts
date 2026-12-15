'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { call, type NotificationItem } from './api.ts';
import { unreadAmong } from './inbox-tabs.ts';

/** How long Undo is offered before an entry marked done is cleared for good. */
const UNDO_MS = 5_000;

type Inbox = { notifications: NotificationItem[]; unreadCount: number };

/**
 * Done, with a moment to take it back: entries marked done leave the list
 * at once and are cleared (a real delete, as Dismiss always was) after
 * `UNDO_MS`, when the next are marked done, or when `open` turns false.
 * Undo in that time puts them back as they were, with nothing sent.
 */
export function useInboxDone(open: boolean) {
  const queryClient = useQueryClient();
  const [held, setHeld] = useState<readonly string[]>([]);
  const [failed, setFailed] = useState(false);
  const heldNow = useRef<readonly string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const remove = useMutation({
    mutationFn: (id: string) =>
      call(contracts['notifications.delete'], { params: { notificationId: id } }),
    onError: () => setFailed(true),
    // Asked again either way: a failed one comes back into the list.
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const { mutate } = remove;

  const hold = useCallback((ids: readonly string[]) => {
    heldNow.current = ids;
    setHeld(ids);
  }, []);

  const stopTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  /** Clear what is held now: out of the cached list at once, then deleted. */
  const commit = useCallback(() => {
    stopTimer();
    const ids = heldNow.current;
    if (ids.length === 0) return;
    hold([]);
    const gone = new Set(ids);
    queryClient.setQueryData<Inbox>(['notifications'], (inbox) =>
      inbox
        ? {
            notifications: inbox.notifications.filter((item) => !gone.has(item.id)),
            unreadCount: Math.max(0, inbox.unreadCount - unreadAmong(inbox.notifications, gone)),
          }
        : inbox,
    );
    for (const id of ids) mutate(id);
  }, [hold, mutate, queryClient, stopTimer]);

  const done = useCallback(
    (ids: readonly string[]) => {
      if (ids.length === 0) return;
      commit();
      setFailed(false);
      hold(ids);
      timer.current = setTimeout(commit, UNDO_MS);
    },
    [commit, hold],
  );

  const undo = useCallback(() => {
    stopTimer();
    hold([]);
  }, [hold, stopTimer]);

  // Shut, or gone: what was held is cleared now rather than left waiting.
  useEffect(() => {
    if (!open) commit();
  }, [open, commit]);
  useEffect(() => commit, [commit]);

  return { held, done, undo, failed };
}
