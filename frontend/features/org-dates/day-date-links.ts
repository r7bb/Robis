/**
 * Where a yearly date on Your day leads (O7): the date itself on the
 * workspace's Yearly dates page, by an anchor that page scrolls to and
 * marks, and the seat it is for, on the seat's own page. Pure, so it is
 * tested without a browser.
 */

const ANCHOR_PREFIX = 'date-';

/** The id a date's row carries on the Yearly dates page, which scrolls to it and marks it. */
export const orgDateAnchor = (dateId: string): string => `${ANCHOR_PREFIX}${dateId}`;

type Linked = { id: string; workspaceId: string; seatId: string | null };

/** The date on its Yearly dates page, and its seat's page when it is a seat's. */
export function dayDateLinks(date: Linked): { date: string; seat: string | null } {
  const seats = `/workspaces/${encodeURIComponent(date.workspaceId)}/seats`;
  return {
    date: `${seats}/dates#${orgDateAnchor(date.id)}`,
    seat: date.seatId ? `${seats}/${encodeURIComponent(date.seatId)}` : null,
  };
}

/**
 * A translated line split around one placeholder left unfilled, so the
 * part it stands for can be a link of its own: "As {seat}, Senate" gives
 * "As " and ", Senate". Null when the line has no such placeholder.
 */
export function splitAround(
  line: string,
  placeholder: string,
): { before: string; after: string } | null {
  const at = line.indexOf(placeholder);
  if (at < 0) return null;
  return { before: line.slice(0, at), after: line.slice(at + placeholder.length) };
}
