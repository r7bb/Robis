'use client';

import type { ComponentPropsWithRef } from 'react';

/**
 * A date field that says what it is for while empty. Empty, Chrome and
 * Firefox fill a date field with "mm/dd/yyyy", which reads as a form to fill
 * rather than saying what the day is for. Here, empty and not in use, the
 * browser's text is hidden under faint words ("No due day", "Aim for a
 * day"), kept to one line; in use, the field shows to type into, and the calendar button
 * stays throughout. The words are for the eye only: the field keeps its own
 * label for a screen reader, and they never block a click.
 *
 * Given `shown`, a day that is set is written the same way, in the app's
 * own words for a day ("20 Jan 2027") rather than the browser's
 * "01/20/2027", until the field is in use.
 *
 * The field's own classes must give it a 1px border and the padding named
 * by `inset` (`px-2` unless told), as the words are lined up to that. `box`
 * sizes the whole, as the field's place in its row.
 */
export function WordedDate({
  value,
  words,
  shown,
  className = '',
  box = '',
  inset = 'px-2',
  ...field
}: Omit<ComponentPropsWithRef<'input'>, 'type' | 'value'> & {
  value: string;
  words: string;
  /** The day set, in the app's words; left out, the browser writes it. */
  shown?: string;
  box?: string;
  inset?: string;
}) {
  const over = value ? (shown ?? null) : words;
  const hidden = !value
    ? 'text-transparent focus:text-faint'
    : shown
      ? 'text-transparent focus:text-content'
      : '';
  return (
    <span className={`group/date relative flex min-w-0 ${box}`}>
      <input {...field} type="date" value={value} className={`${className} w-full ${hidden}`} />
      {over === null ? null : (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-0 flex items-center overflow-hidden whitespace-nowrap border border-transparent ${inset} text-sm ${value ? 'text-content' : 'text-faint'} group-focus-within/date:hidden`}
        >
          {over}
        </span>
      )}
    </span>
  );
}
