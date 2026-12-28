'use client';

import type { EditorState } from '@codemirror/state';
import { createPortal } from 'react-dom';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { ON_TINT_FAINT } from '../../../lib/selection-ink.ts';
import type { CardPlace } from '../../chat/issue-hover-card.ts';
import { codeStateAt, fenceLineNumbers } from '../editor-lines.ts';
import { type SlashItem, slashQuery } from '../markdown-edits.ts';

/**
 * The slash menu: `/` at the start of a line lists what can go there, the
 * words typed after it narrow the list, the arrows move, Enter or Tab puts
 * one in and Escape leaves the `/` as written. The editor keeps the focus;
 * the list is its active descendant, so a screen reader follows along.
 */

/** Where the slash and what is typed after it sit, and what that is. */
export type SlashAt = { from: number; to: number; query: string };

export const SLASH_LIST_ID = 'doc-slash-menu';
export const slashOptionId = (index: number) => `${SLASH_LIST_ID}-${index}`;

export const SLASH_LABELS: Record<SlashItem, MessageKey> = {
  h1: 'doc.editor.h1',
  h2: 'doc.editor.h2',
  h3: 'doc.editor.h3',
  bullet: 'doc.editor.bullet',
  ordered: 'doc.editor.ordered',
  task: 'doc.editor.task',
  quote: 'doc.editor.quote',
  divider: 'doc.editor.divider',
  code: 'doc.editor.code',
  issue: 'doc.editor.issue',
};

const MARKS: Record<SlashItem, string> = {
  h1: '#',
  h2: '##',
  h3: '###',
  bullet: '-',
  ordered: '1.',
  task: '[ ]',
  quote: '>',
  divider: '---',
  code: '```',
  issue: 'RB-1',
};

/** The slash being typed at the caret, if any; never inside a code block. */
export function slashAt(state: EditorState): SlashAt | null {
  const { main } = state.selection;
  if (state.selection.ranges.length !== 1 || !main.empty) return null;
  const line = state.doc.lineAt(main.head);
  const query = slashQuery(
    state.sliceDoc(line.from, main.head),
    state.sliceDoc(main.head, line.to),
  );
  if (query === null) return null;
  if (codeStateAt(fenceLineNumbers(state.doc.iterLines()), line.number)) return null;
  return { from: line.from, to: main.head, query };
}

export function SlashMenu({
  items,
  active,
  place,
  label,
  wordsOf,
  onChoose,
}: {
  items: readonly SlashItem[];
  active: number;
  place: CardPlace;
  label: string;
  wordsOf: (item: SlashItem) => string;
  onChoose: (item: SlashItem) => void;
}) {
  return createPortal(
    <div
      id={SLASH_LIST_ID}
      role="listbox"
      aria-label={label}
      style={{ left: place.left, top: place.top, bottom: place.bottom }}
      className="fixed z-50 max-h-72 w-60 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-line/80 bg-raised p-1 shadow-card"
    >
      {items.map((item, index) => (
        // biome-ignore lint/a11y/useFocusableInteractive: an active descendant; the focus stays in the field that owns the list
        <div
          key={item}
          id={slashOptionId(index)}
          role="option"
          aria-selected={index === active}
          // The editor keeps the focus: a press chooses without taking it.
          onMouseDown={(event) => {
            event.preventDefault();
            onChoose(item);
          }}
          className={`group flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-sm ${
            index === active ? 'bg-accent/15 text-content' : 'text-muted hover:bg-content/5'
          }`}
        >
          <span>{wordsOf(item)}</span>
          <span aria-hidden="true" className={`font-mono text-xs ${ON_TINT_FAINT}`}>
            {MARKS[item]}
          </span>
        </div>
      ))}
    </div>,
    document.body,
  );
}
