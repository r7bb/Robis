/**
 * A dialog or panel's way out (`[data-leaving]` in globals.css): it fades
 * and sinks a little before it closes, rather than vanishing, and a little
 * quicker than it came in, so closing never feels slow.
 */
export const LEAVE_MS = 190;

type Leaver = { dataset: DOMStringMap };

type LeaveOptions = {
  /** The person asked for less motion: close at once. */
  reduced: boolean;
  /** Runs `run` after `ms`, returning a cancel; a timeout by default. */
  wait?: (run: () => void, ms: number) => () => void;
};

function timeout(run: () => void, ms: number): () => void {
  const id = setTimeout(run, ms);
  return () => clearTimeout(id);
}

/**
 * Marks `element` as leaving and calls `done` once its way out has played,
 * or at once with reduced motion or no element. Returns a cancel for the
 * wait, or null when it was already leaving, so a second press of Escape
 * or Close does not close it twice.
 */
export function beginLeaving(
  element: Leaver | null,
  { reduced, wait = timeout }: LeaveOptions,
  done: () => void,
): (() => void) | null {
  if (element?.dataset.leaving !== undefined) return null;
  if (!element || reduced) {
    done();
    return () => {};
  }
  element.dataset.leaving = '';
  return wait(done, LEAVE_MS);
}
