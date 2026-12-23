/**
 * Where a key moves among the parts' tabs (`everything.tsx`), the ARIA tabs
 * pattern: the arrows step to the part beside, wrapping round at either
 * end, and Home and End go to the first and the last. Any other key moves
 * nothing, so the page keeps it.
 */
export function partForKey(current: number, key: string, count: number): number | null {
  if (count <= 0) return null;
  const wrap = (index: number) => (index + count) % count;
  if (key === 'ArrowRight') return wrap(current + 1);
  if (key === 'ArrowLeft') return wrap(current - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}
