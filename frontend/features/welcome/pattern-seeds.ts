import { TINTS, type Tint, tintOf } from '../../lib/tints.ts';

/** Enough tries that every tint is found: each try lands on a given tint about one time in six. */
const TRIES = 300;

/**
 * A seed that draws `tint`: `base` with a counter after it, counting up
 * until the hash lands there. Stays inside the seed rule (lowercase
 * letters, digits and dashes, 32 at most) for a base of up to 26.
 */
export function seedOfTint(tint: Tint, base: string): string {
  for (let n = 0; n < TRIES; n += 1) {
    const seed = `${base}-${n}`;
    if (tintOf(seed) === tint) return seed;
  }
  return `${base}-0`;
}

/**
 * The patterns the picker offers: one for each tint, so no two look the
 * same. `own` comes first (the pattern already chosen, or the one derived
 * from the account) and keeps its tint; the other tints follow in the
 * family's order, each from `base`.
 */
export function patternSeeds(own: string | null, base: string): string[] {
  const ownTint = own === null ? null : tintOf(own);
  const others = TINTS.filter((tint) => tint !== ownTint).map((tint) => seedOfTint(tint, base));
  return own === null ? others : [own, ...others];
}
