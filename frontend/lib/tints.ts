/**
 * The colour family's names, in the order a list of things is coloured.
 *
 * The values live in `globals.css` (one block and one ink per tint, deep in
 * dark schemes and bright in light ones); Tailwind exposes them as
 * `bg-tint-<name>` and `text-tint-<name>-ink`. This module only chooses
 * which tint a thing wears.
 */
export const TINTS = ['lime', 'coral', 'sky', 'sage', 'amber', 'lilac'] as const;

export type Tint = (typeof TINTS)[number];

/**
 * The tint for a stable key (a person's id, a board's id), so the same
 * thing wears the same colour on every screen and every visit. A string
 * hash, not a random pick: it must not change between renders.
 */
export function tintOf(key: string): Tint {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length] ?? 'sky';
}

/** The tint for the n-th of a fixed list, cycling, for things with an order rather than an id. */
export function tintAt(index: number): Tint {
  return TINTS[((index % TINTS.length) + TINTS.length) % TINTS.length] ?? 'sky';
}

/**
 * Class names for a tinted block and its ink, written out in full so
 * Tailwind's scanner finds every one (it cannot see a built-up string).
 */
export const TINT_CLASSES: Record<Tint, { block: string; ink: string }> = {
  lime: { block: 'bg-tint-lime', ink: 'text-tint-lime-ink' },
  coral: { block: 'bg-tint-coral', ink: 'text-tint-coral-ink' },
  sky: { block: 'bg-tint-sky', ink: 'text-tint-sky-ink' },
  sage: { block: 'bg-tint-sage', ink: 'text-tint-sage-ink' },
  amber: { block: 'bg-tint-amber', ink: 'text-tint-amber-ink' },
  lilac: { block: 'bg-tint-lilac', ink: 'text-tint-lilac-ink' },
};
