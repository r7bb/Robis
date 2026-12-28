'use client';

import { useMemo } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { currentHeading, outlineOf } from './outline.ts';

/** Contents only once there is something to choose between. */
const FEWEST_HEADINGS = 2;

/**
 * A document's contents, from its `#` headings: each opens its place in the
 * text, the caret at the start of the heading, and the section the caret is
 * in is marked. Shown from two headings up.
 */
export function DocumentOutline({
  text,
  caret,
  onGo,
}: {
  text: string;
  caret: number | null;
  /** Put the caret at `offset` in the text and bring it into view. */
  onGo: (offset: number) => void;
}) {
  const { t } = useT();
  const headings = useMemo(() => outlineOf(text), [text]);
  if (headings.length < FEWEST_HEADINGS) return null;
  const here = caret === null ? -1 : currentHeading(headings, caret);

  return (
    <nav
      aria-label={t('doc.contents')}
      className="mt-4 rounded-xl border border-line/60 bg-raised/60 px-3 py-2.5"
    >
      <p className="px-1.5 text-[0.6875rem] font-medium text-faint">{t('doc.contents')}</p>
      <ol className="mt-1 space-y-px">
        {headings.map((heading, index) => (
          <li
            key={`${heading.offset}-${heading.title}`}
            style={{ paddingLeft: `${(heading.level - 1) * 0.875}rem` }}
          >
            <button
              type="button"
              onClick={() => onGo(heading.offset)}
              aria-current={index === here ? 'location' : undefined}
              className={`w-full truncate rounded-md px-1.5 py-0.5 text-left text-sm transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                index === here ? 'font-medium text-content' : 'text-muted'
              }`}
            >
              {heading.title}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
