'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';
import { DRAFT_SAVE_DELAY_MS, draftKey, draftToKeep, draftToRestore } from './kept-draft.ts';
import { getSyncEngine } from './sync.ts';

type Pending = { box: string; text: string } | null;

/*
 * A draft that cannot be kept (storage full, private browsing) costs only
 * the convenience: the words are still in the box, so the failure is let go.
 */
function keep(pending: RefObject<Pending>): void {
  const waiting = pending.current;
  if (!waiting) return;
  pending.current = null;
  void getSyncEngine()
    .remember(draftKey(waiting.box), draftToKeep(waiting.text, Date.now()))
    .catch(() => undefined);
}

/**
 * Keeps a text box's unsent words on this device, per box, and puts them
 * back when the box comes again: after a reload, another page, or another
 * channel and back. Sending empties the box, which forgets the draft.
 *
 * `box` names the box (`comment:<issue id>`), or null to keep nothing.
 * Kept words go back only into an empty box, never over what is there.
 */
export function useKeptDraft(
  box: string | null,
  text: string,
  setText: (text: string) => void,
): void {
  const pending = useRef<Pending>(null);
  const latest = useRef(text);
  latest.current = text;
  const put = useRef(setText);
  put.current = setText;
  // The box whose draft has been looked for; nothing is written before,
  // or the empty box would forget the draft before it came back.
  const [readyFor, setReadyFor] = useState<string | null>(null);

  useEffect(() => {
    if (!box) return;
    let live = true;
    getSyncEngine()
      .recall<unknown>(draftKey(box))
      .catch(() => undefined)
      .then((kept) => {
        if (!live) return;
        const words = draftToRestore(kept, Date.now());
        if (words && latest.current === '') put.current(words);
        setReadyFor(box);
      });
    return () => {
      live = false;
      // Leaving this box (or the page): what was typed is written now.
      keep(pending);
    };
  }, [box]);

  useEffect(() => {
    if (!box || readyFor !== box) return;
    pending.current = { box, text };
    const timer = setTimeout(() => keep(pending), DRAFT_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [box, text, readyFor]);
}
