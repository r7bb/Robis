'use client';

import { type RefObject, useMemo } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { currentHeading, outlineOf } from './outline.ts';

/** Contents only once there is something to choose between. */
const FEWEST_HEADINGS = 2;

/** The style a mirror copies from the box, so its text wraps the same way. */
const MIRRORED = [
  'boxSizing',
  'width',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'tabSize',
] as const;

/**
 * Scroll a text box so `offset` sits near its top. Wrapped lines make a
 * line count wrong, so the text before it is laid out in an unseen copy of
 * the box, and its height says how far down it is.
 */
function scrollBoxTo(box: HTMLTextAreaElement, offset: number) {
  const style = getComputedStyle(box);
  const mirror = document.createElement('div');
  for (const property of MIRRORED) mirror.style[property] = style[property];
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    height: 'auto',
    top: '0',
    left: '-9999px',
  });
  mirror.textContent = box.value.slice(0, offset);
  document.body.append(mirror);
  const above = mirror.scrollHeight - Number.parseFloat(style.paddingBottom);
  mirror.remove();
  const line = Number.parseFloat(style.lineHeight) || 20;
  box.scrollTop = Math.max(0, above - line * 2);
}

/**
 * A document's contents, from its `#` headings: each opens its place in the
 * text, the caret at the start of the heading, and the section the caret is
 * in is marked. Shown from two headings up.
 */
export function DocumentOutline({
  text,
  caret,
  box,
}: {
  text: string;
  caret: number | null;
  box: RefObject<HTMLTextAreaElement | null>;
}) {
  const { t } = useT();
  const headings = useMemo(() => outlineOf(text), [text]);
  if (headings.length < FEWEST_HEADINGS) return null;
  const here = caret === null ? -1 : currentHeading(headings, caret);

  function go(offset: number) {
    const element = box.current;
    if (!element) return;
    element.focus({ preventScroll: true });
    element.setSelectionRange(offset, offset);
    scrollBoxTo(element, offset);
  }

  return (
    <nav
      aria-label={t('doc.contents')}
      className="mt-4 rounded-xl border border-line/60 bg-raised/60 px-3 py-2.5"
    >
      <p className="px-1.5 text-[11px] font-medium text-faint">{t('doc.contents')}</p>
      <ol className="mt-1 space-y-px">
        {headings.map((heading, index) => (
          <li
            key={`${heading.offset}-${heading.title}`}
            style={{ paddingLeft: `${(heading.level - 1) * 0.875}rem` }}
          >
            <button
              type="button"
              onClick={() => go(heading.offset)}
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
