/**
 * Which way a block runs, seen from the issue you are on: it waits on the
 * other issue, or it holds the other one up.
 */
export type BlockWay = 'waits' | 'holds';

export const BLOCK_WAYS = [
  { way: 'waits', label: 'Waits on', placeholder: 'Waits on, by key: REL-12' },
  { way: 'holds', label: 'Holds up', placeholder: 'Holds up, by key: REL-14' },
] as const satisfies readonly { way: BlockWay; label: string; placeholder: string }[];

/** The link to write for a block made from `here`: which issue waits, which blocks. */
export function blockLink(
  way: BlockWay,
  here: string,
  other: string,
): { blockedId: string; blockerId: string } {
  return way === 'waits'
    ? { blockedId: here, blockerId: other }
    : { blockedId: other, blockerId: here };
}
