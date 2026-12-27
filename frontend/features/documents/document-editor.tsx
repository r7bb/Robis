'use client';

import { type ReactNode, type RefObject, useMemo, useRef } from 'react';
import { type EditorLine, editorLines } from './editor-lines.ts';
import { HEADING_WORDS, RULE_COLOUR, SAME_LAYOUT } from './editor-styles.ts';

function drawn(line: EditorLine, index: number): ReactNode {
  if (line.kind === 'text') return line.text;
  if (line.kind === 'echo') {
    // The title, already above: said again quietly rather than as a second heading.
    return (
      <span key={index} className="text-muted">
        {line.text}
      </span>
    );
  }
  return (
    <span key={index} data-heading-level={line.level}>
      <span className={`text-muted ${RULE_COLOUR[line.level]}`}>{line.marks}</span>
      <span className={HEADING_WORDS[line.level]}>{line.words}</span>
    </span>
  );
}

/**
 * The document's words, as everyone edits them: a plain text box, so the
 * caret, selection, typing in any language, undo and the shared text work
 * as a browser's own box does, over a copy of its words drawn the way they
 * read (the backdrop technique of react-simple-code-editor and
 * highlight-within-textarea). The box's own letters are see-through and
 * the copy behind shows instead, so a line starting with `#` reads as a
 * heading while it is typed. The copy sets the height and the box fills
 * it, so neither scrolls on its own and the page scrolls them together.
 */
export function DocumentEditor({
  text,
  title,
  boxRef,
  label,
  placeholder,
  onChange,
  onSelect,
  onBlur,
}: {
  text: string;
  /** The title shown above, so a first line that only repeats it reads quietly. */
  title: string | null;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  label: string;
  placeholder: string;
  onChange: (event: React.ChangeEvent<HTMLTextAreaElement>) => void;
  onSelect: (event: React.SyntheticEvent<HTMLTextAreaElement>) => void;
  onBlur: () => void;
}) {
  const behind = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => editorLines(text, title), [text, title]);

  return (
    <div
      data-print-hide=""
      className="relative mt-6 min-h-[28rem] overflow-hidden rounded-xl border border-line/70 bg-raised text-content shadow-card transition focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/60 sm:min-h-[36rem]"
    >
      <div
        ref={behind}
        aria-hidden="true"
        data-editor-backdrop=""
        className={`pointer-events-none select-none ${SAME_LAYOUT}`}
      >
        {lines.flatMap((line, index) =>
          index === 0 ? [drawn(line, index)] : ['\n', drawn(line, index)],
        )}
        {/* Gives a last empty line its height, as the box gives it room for the caret. */}
        {'​'}
      </div>
      <textarea
        ref={boxRef}
        value={text}
        onChange={onChange}
        onSelect={onSelect}
        onBlur={onBlur}
        // Should the box ever scroll itself (a caret revealed before the copy grows), the copy follows.
        onScroll={(event) => {
          const copy = behind.current;
          if (copy) copy.style.translate = `0 ${-event.currentTarget.scrollTop}px`;
        }}
        spellCheck={false}
        placeholder={placeholder}
        aria-label={label}
        className={`absolute inset-0 h-full w-full resize-none overflow-hidden bg-transparent text-content caret-content outline-none [-webkit-text-fill-color:transparent] selection:bg-accent/30 placeholder:[-webkit-text-fill-color:rgb(var(--faint))] ${SAME_LAYOUT}`}
      />
    </div>
  );
}
