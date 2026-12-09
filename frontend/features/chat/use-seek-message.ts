'use client';

import { useEffect, useRef, useState } from 'react';
import { revealBriefly } from '../../lib/use-scroll-to-hash.ts';
import { SEEK_MESSAGE, seekNext } from './chat-place.ts';

/** How long "too far back" stays up when a quoted message cannot be found. */
const MISSING_SHOWN_MS = 4000;
/** Frames to wait for a message just loaded to be drawn before giving up on showing it. */
const DRAW_FRAMES = 30;

/** What loading an older page settles to: enough to tell what to do next. */
export type OlderPage = {
  isError: boolean;
  hasNextPage: boolean;
  data?: { pages: readonly { messages: readonly { id: string }[] }[] };
};

const nextFrame = () => new Promise<void>((done) => requestAnimationFrame(() => done()));

/** The message's row once it is drawn, or null if it never is. */
async function drawn(id: string): Promise<HTMLElement | null> {
  for (let frame = 0; frame < DRAW_FRAMES; frame++) {
    const row = document.getElementById(`message-${id}`);
    if (row) return row;
    await nextFrame();
  }
  return null;
}

const holds = (page: OlderPage, id: string) =>
  page.data?.pages.some((p) => p.messages.some((message) => message.id === id)) ?? false;

/** What one search needs: whether it is still the one wanted, and the room's hands. */
type SeekHands = {
  isCurrent: () => boolean;
  loadOlder: () => Promise<OlderPage>;
  holdStill: () => void;
  onMissing: () => void;
};

/** Load older pages, each waited for, until the message is there; then bring it into view. */
async function seek(id: string, hands: SeekHands): Promise<void> {
  hands.holdStill();
  let state = {
    found: document.getElementById(`message-${id}`) !== null,
    hasOlder: true,
    pagesTried: 0,
    failed: false,
  };
  let step = seekNext(state);
  while (step === 'load') {
    const page = await hands.loadOlder();
    if (!hands.isCurrent()) return;
    state = {
      found: holds(page, id),
      hasOlder: page.hasNextPage,
      pagesTried: state.pagesTried + 1,
      failed: page.isError,
    };
    step = seekNext(state);
  }
  if (step === 'give-up') return hands.onMissing();
  const row = await drawn(id);
  if (!row || !hands.isCurrent()) return;
  hands.holdStill();
  revealBriefly(row);
}

/**
 * A reply's quote whose original is not loaded yet asks for it
 * (`SEEK_MESSAGE`): older pages are loaded one at a time, each waited for,
 * until it is there, and it is brought into view. A newer ask, or leaving
 * the room, stops the search. `holdStill` is called as it starts and just
 * before the jump, so the list stops keeping to its newest message. True for
 * a moment when the message could not be found: further back than the
 * search goes, gone, or a page would not load.
 */
export function useSeekMessage({
  loadOlder,
  holdStill,
}: {
  loadOlder: () => Promise<OlderPage>;
  holdStill: () => void;
}): boolean {
  const [missing, setMissing] = useState(false);
  const latest = useRef({ loadOlder, holdStill });
  latest.current = { loadOlder, holdStill };

  useEffect(() => {
    // The search under way; a newer one, or leaving, makes older ones stop.
    let current = 0;
    const onSeek = (event: Event) => {
      const id = (event as CustomEvent<unknown>).detail;
      if (typeof id !== 'string') return;
      current += 1;
      const run = current;
      setMissing(false);
      void seek(id, {
        isCurrent: () => run === current,
        loadOlder: () => latest.current.loadOlder(),
        holdStill: () => latest.current.holdStill(),
        onMissing: () => setMissing(true),
      }).catch(() => {
        // A page that threw rather than settled: said, as one that failed is.
        if (run === current) setMissing(true);
      });
    };
    window.addEventListener(SEEK_MESSAGE, onSeek);
    return () => {
      current = -1;
      window.removeEventListener(SEEK_MESSAGE, onSeek);
    };
  }, []);

  useEffect(() => {
    if (!missing) return;
    const timer = window.setTimeout(() => setMissing(false), MISSING_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [missing]);

  return missing;
}
