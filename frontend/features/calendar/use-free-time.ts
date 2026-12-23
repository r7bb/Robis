'use client';

import { useEffect, useRef, useState } from 'react';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { addPick, type Busy, type PickOutcome, removePick, type Slot } from './free-time.ts';

/** What the last pick came to, for the line under the picks to say. */
export type FreeNote = { outcome: PickOutcome | 'badRange'; kept: readonly Slot[] };

/**
 * Share free time: whether the week is in that mode, the stretches picked
 * so far, and what became of the last one. Escape leaves the mode unless a
 * field, a dialog or a drag has it; the picks are kept for coming back, and
 * Clear is what lets them go. Nothing leaves the page but what is copied.
 */
export function useFreeTime({ onLeave }: { onLeave: () => void }) {
  const [on, setOn] = useState(false);
  const [slots, setSlots] = useState<readonly Slot[]>([]);
  const [note, setNote] = useState<FreeNote | null>(null);
  const leaving = useRef(onLeave);
  leaving.current = onLeave;

  const leave = () => {
    setOn(false);
    setNote(null);
    leaving.current();
  };

  useEffect(() => {
    if (!on) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busyElsewhere(event)) return;
      event.preventDefault();
      setOn(false);
      setNote(null);
      leaving.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [on]);

  return {
    on,
    slots,
    note,
    toggle: () => (on ? leave() : setOn(true)),
    leave,
    /** Adds a stretch (null when the times given make none), kept clear of `busy` and the past. */
    add: (slot: Slot | null, busy: readonly Busy[]) => {
      if (!slot) {
        setNote({ outcome: 'badRange', kept: [] });
        return;
      }
      const result = addPick(slots, slot, busy, Date.now());
      setSlots(result.slots);
      setNote({ outcome: result.outcome, kept: result.kept });
    },
    remove: (index: number) => {
      setSlots(removePick(slots, index));
      setNote(null);
    },
    clear: () => {
      setSlots([]);
      setNote(null);
    },
  };
}

export type FreeTime = ReturnType<typeof useFreeTime>;
