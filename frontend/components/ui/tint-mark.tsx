import { markLetter, TINT_CLASSES, tintOf } from '../../lib/tints.ts';
import { LETTERS } from './avatar.tsx';

const SIZES = {
  xs: 'h-4 w-4 rounded text-[0.5625rem]',
  md: 'h-6 w-6 rounded-md text-xs',
  lg: 'h-10 w-10 rounded-xl text-base',
  xl: 'h-11 w-11 rounded-xl text-lg',
} as const;

export type TintMarkSize = keyof typeof SIZES;

/**
 * A board's or a space's own square: its first letter on its tint, like an
 * app in a dock, so the same place is the same colour in the sidebar, on
 * the home and at the top of its page. Decorative: the name is always
 * written beside it.
 */
export function TintMark({
  id,
  name,
  size = 'md',
  className = '',
}: {
  /** What the colour is taken from: the thing's id, so a rename keeps it. */
  id: string;
  /** Unknown while it loads: the mark shows its colour with a dot until then. */
  name: string | undefined;
  size?: TintMarkSize;
  className?: string;
}) {
  const { block, ink } = TINT_CLASSES[tintOf(id)];
  return (
    <span
      aria-hidden="true"
      // From an attribute, not text, for the same reason as Avatar's
      // initials: a letter inside a labelled button is not in its label.
      data-letters={markLetter(name ?? '')}
      className={`grid shrink-0 select-none place-items-center font-semibold leading-none ${LETTERS} ${block} ${ink} ${SIZES[size]} ${className}`}
    />
  );
}
