/** A cycle's progress as the board shows it: done of the issues that count. */
export type CycleCount = { id: string; done: number; counted: number };

/**
 * Whether the cycle was finished just now, between two looks at the same
 * cycle: short of done before, every counted issue done now. Never for a
 * cycle already finished when the board opened, nor one with nothing in it.
 */
export function cycleJustFinished(before: CycleCount | null, now: CycleCount): boolean {
  if (!before || before.id !== now.id || now.counted === 0) return false;
  const wasShort = before.done < before.counted;
  return wasShort && now.done >= now.counted;
}
