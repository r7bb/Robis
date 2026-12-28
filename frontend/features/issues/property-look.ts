/**
 * How an issue's properties look in its rail: each a value that can be
 * changed in place, not a box on a form. No border or fill until the
 * pointer is over it, the accent ring when it has focus, and for someone
 * who may only read, the plain value with no arrow and nothing faded.
 */

/** A drop-down list in the rail (status, priority, assignee). */
export const VALUE_SELECT =
  'h-8 w-full min-w-0 rounded-md border border-transparent bg-transparent px-2 text-sm text-content outline-none transition-colors hover:bg-content/5 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:!bg-none disabled:!opacity-100 disabled:hover:bg-transparent';

/** A typed value in the rail (the due day, the estimate). */
export const VALUE_FIELD =
  'h-8 rounded-md border border-transparent bg-transparent px-2 text-sm text-content outline-none transition-colors placeholder:text-faint hover:bg-content/5 focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:hover:bg-transparent';

/**
 * The same look for drop-down lists other features draw (cycle, release,
 * parent), applied from the cell they sit in, and their empty notes lined
 * up with the values beside them.
 */
export const VALUE_CELL =
  '[&>select]:h-8 [&>select]:border-transparent [&>select]:bg-transparent [&>select]:py-0 [&>select:enabled:hover]:bg-content/5 [&>select:disabled]:!bg-none [&>select:disabled]:!opacity-100 [&>p]:flex [&>p]:min-h-8 [&>p]:items-center [&>p]:px-2';

/**
 * A small action among the values (quick due days, Clear): small words, but
 * at least 24px to press with a mouse (WCAG 2.2 target size) and finger-sized
 * on a touch screen.
 */
export const VALUE_CHIP =
  'inline-flex min-h-6 items-center rounded px-1.5 text-xs text-muted transition-colors [@media(pointer:coarse)]:min-h-11 [@media(pointer:coarse)]:px-3 hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
