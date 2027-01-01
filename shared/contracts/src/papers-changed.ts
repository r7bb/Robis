/**
 * The organiser's changed papers nudge on Your day, without a database:
 * which meetings whose papers were sent are checked for papers whose words
 * changed since, and which are listed. Checking a paper reads its words in
 * full, so only the soonest few meetings with a sent paper are checked; a
 * meeting further on waits until one of those is told, called off or over.
 */

/**
 * The most meetings checked, and so listed: the soonest in the week ahead
 * with a sent paper the reader may open. Each carries at most 20 papers,
 * so Your day reads at most 200 documents' words for it, each once.
 */
export const PAPERS_CHANGED_CHECKED = 10;

/** A meeting whose papers were sent, as the nudge orders it. */
export type SentMeeting = { meetingId: string; startsAt: Date };

const soonestFirst = (a: SentMeeting, b: SentMeeting) =>
  a.startsAt.getTime() - b.startsAt.getTime() || a.meetingId.localeCompare(b.meetingId);

/**
 * The meetings to check: those with a sent paper the reader may open
 * (`withSentPapers`, by meeting id), soonest first, at most
 * PAPERS_CHANGED_CHECKED.
 */
export function meetingsToCheck<T extends SentMeeting>(
  coming: readonly T[],
  withSentPapers: ReadonlySet<string>,
): T[] {
  return coming
    .filter((meeting) => withSentPapers.has(meeting.meetingId))
    .sort(soonestFirst)
    .slice(0, PAPERS_CHANGED_CHECKED);
}

/** The checked meetings with a paper changed since sent, in order, each with how many changed. */
export function meetingsChanged<T extends SentMeeting>(
  checked: readonly T[],
  changed: ReadonlyMap<string, number>,
): (T & { changed: number })[] {
  return checked.flatMap((meeting) => {
    const n = changed.get(meeting.meetingId) ?? 0;
    return n > 0 ? [{ ...meeting, changed: n }] : [];
  });
}
