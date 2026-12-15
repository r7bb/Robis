'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useLive } from '../workspace/live.tsx';

/** How long someone counts as typing after the last word of it was heard. */
const TYPING_FOR_MS = 4000;
/** This page says it is typing at most this often; the gateway keeps to its own pace too. */
const SAY_EVERY_MS = 2000;

/**
 * Who else is typing in `channelId`, by name, and a function to say that
 * this person is. Nothing is kept: a name goes four seconds after its last
 * word, and the list empties when the channel changes.
 */
export function useTyping(
  channelId: string | null,
  /** A direct conversation's id rather than a room's. */
  direct = false,
): { names: string[]; typed: () => void } {
  const { subscribeTyping, sendTyping } = useLive();
  const [typing, setTyping] = useState<ReadonlyMap<string, { name: string; at: number }>>(
    new Map(),
  );
  const lastSaid = useRef(0);

  useEffect(() => {
    setTyping(new Map());
    if (!channelId) return;
    return subscribeTyping((heard) => {
      if (heard.channelId !== channelId || Boolean(heard.direct) !== direct) return;
      setTyping((now) => new Map(now).set(heard.userId, { name: heard.name, at: Date.now() }));
    });
  }, [channelId, direct, subscribeTyping]);

  // Each name goes four seconds after it was last heard; nothing ticks while nobody types.
  useEffect(() => {
    if (typing.size === 0) return;
    const oldest = Math.min(...[...typing.values()].map((entry) => entry.at));
    const timer = setTimeout(
      () => {
        const cutoff = Date.now() - TYPING_FOR_MS;
        setTyping((now) => new Map([...now].filter(([, entry]) => entry.at > cutoff)));
      },
      Math.max(0, oldest + TYPING_FOR_MS - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [typing]);

  const typed = useCallback(() => {
    if (!channelId) return;
    const now = Date.now();
    if (now - lastSaid.current < SAY_EVERY_MS) return;
    lastSaid.current = now;
    sendTyping(channelId, direct);
  }, [channelId, direct, sendTyping]);

  return { names: [...typing.values()].map((entry) => entry.name), typed };
}
