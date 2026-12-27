import { EditorSelection, type Line } from '@codemirror/state';
import type { Command, EditorView, KeyBinding } from '@codemirror/view';
import { shapeOf } from '../editor-lines.ts';
import { parseInline } from '../inline-marks.ts';
import {
  continuation,
  type LineKind,
  linkAround,
  setLineKind,
  toggleTaskLine,
  toggleWrap,
  type Wrapped,
} from '../markdown-edits.ts';
import { editorHost, issuePrefixes } from './editor-host.ts';

/**
 * The editor's commands, each one edit to the shared text built from the
 * plain functions in `markdown-edits.ts`, so it undoes in one step and
 * reaches everyone editing as one change.
 */

/** How many characters either side of a selection a wrap looks at. */
const AROUND = 3;

/** Replace the line's words with `next`, if they changed. */
function lineChange(line: Line, next: string) {
  return next === line.text ? [] : [{ from: line.from, to: line.to, insert: next }];
}

/** Tick or clear the checklist item on the line holding `pos`. True when it was one. */
export function toggleTaskAt(view: EditorView, pos: number): boolean {
  const line = view.state.doc.lineAt(pos);
  const next = toggleTaskLine(line.text);
  if (next === null) return false;
  view.dispatch({ changes: lineChange(line, next), userEvent: 'input.toggle' });
  return true;
}

/** The distinct lines the selection touches, top to bottom. */
function selectedLines(view: EditorView): Line[] {
  const { doc } = view.state;
  const seen = new Map<number, Line>();
  for (const range of view.state.selection.ranges) {
    for (let at = doc.lineAt(range.from).number; at <= doc.lineAt(range.to).number; at += 1) {
      seen.set(at, doc.line(at));
    }
  }
  return [...seen.values()];
}

/** Turn every selected line into `kind`, or back into words; numbered lines count up. */
export function setKind(kind: LineKind): Command {
  return (view) => {
    const lines = selectedLines(view);
    const changes = lines.flatMap((line, index) => {
      const next = setLineKind(line.text, kind);
      const numbered = kind === 'ordered' ? next.replace(/^(\s*)1\. /, `$1${index + 1}. `) : next;
      return lineChange(line, numbered);
    });
    view.dispatch({ changes, scrollIntoView: true, userEvent: 'input.format' });
    return true;
  };
}

/** Apply a `Wrapped` edit around each selection range. */
function applyAround(
  view: EditorView,
  edit: (selected: string, from: number, to: number) => Wrapped,
) {
  const { state } = view;
  view.dispatch(
    state.changeByRange((range) => {
      const made = edit(state.sliceDoc(range.from, range.to), range.from, range.to);
      return {
        changes: { from: range.from + made.from, to: range.from + made.to, insert: made.insert },
        range: EditorSelection.range(range.from + made.anchor, range.from + made.head),
      };
    }),
    { scrollIntoView: true, userEvent: 'input.format' },
  );
}

/** Bold (`**`) or italic (`*`) on the selected words, or off when they have it. */
export function wrap(mark: string): Command {
  return (view) => {
    const { state } = view;
    applyAround(view, (selected, from, to) =>
      toggleWrap(
        {
          before: state.sliceDoc(Math.max(0, from - AROUND), from),
          selected,
          after: state.sliceDoc(to, to + AROUND),
        },
        mark,
      ),
    );
    return true;
  };
}

export const insertLink: Command = (view) => {
  applyAround(view, (selected) => linkAround(selected));
  return true;
};

/**
 * Enter in a list item or quote carries it on to the next line; on an item
 * with no words yet it ends the list. Anywhere else Enter is Enter.
 */
const continueList: Command = (view) => {
  const { state } = view;
  if (state.selection.ranges.length !== 1 || !state.selection.main.empty) return false;
  const head = state.selection.main.head;
  const line = state.doc.lineAt(head);
  const next = continuation(line.text);
  if (!next) return false;
  if ('end' in next) {
    if (state.sliceDoc(head, line.to).trim() !== '') return false;
    view.dispatch({
      changes: { from: line.from, to: line.to, insert: next.end },
      selection: { anchor: line.from + next.end.length },
      userEvent: 'input',
    });
    return true;
  }
  // The caret inside the marker itself: an ordinary new line.
  const shape = shapeOf(line.text);
  if ('contentFrom' in shape && head - line.from < shape.contentFrom) return false;
  const insert = `\n${next.next}`;
  view.dispatch({
    changes: { from: head, insert },
    selection: { anchor: head + insert.length },
    scrollIntoView: true,
    userEvent: 'input',
  });
  return true;
};

/**
 * Cmd or Ctrl Enter acts on what the caret is in: ticks a checklist item,
 * opens an issue by its key, or opens a link in a new tab.
 */
const activate: Command = (view) => {
  const head = view.state.selection.main.head;
  if (toggleTaskAt(view, head)) return true;
  const host = view.state.facet(editorHost);
  const line = view.state.doc.lineAt(head);
  const pieces = parseInline(line.text, view.state.facet(issuePrefixes), line.from);
  const here = pieces.find((piece) => piece.from <= head && head <= piece.to);
  if (here?.kind === 'issue' && host) {
    host.openIssue(here.key, false);
    return true;
  }
  if ((here?.kind === 'link' || here?.kind === 'url') && here.href) {
    window.open(here.href, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
};

/** Put `text` where the selection is, the caret after it. */
export function insertAt(
  view: EditorView,
  from: number,
  to: number,
  text: string,
  caret = text.length,
) {
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + caret },
    scrollIntoView: true,
    userEvent: 'input',
  });
  view.focus();
}

/**
 * The editor's own keys. Cmd or Ctrl K makes a link here, ahead of the
 * command palette's use of it, which is why it stops there.
 */
export const markdownKeymap: readonly KeyBinding[] = [
  { key: 'Mod-b', run: wrap('**'), preventDefault: true },
  { key: 'Mod-i', run: wrap('*'), preventDefault: true },
  { key: 'Mod-k', run: insertLink, preventDefault: true, stopPropagation: true },
  { key: 'Shift-Mod-7', run: setKind('ordered'), preventDefault: true },
  { key: 'Shift-Mod-8', run: setKind('bullet'), preventDefault: true },
  { key: 'Shift-Mod-9', run: setKind('task'), preventDefault: true },
  { key: 'Mod-Enter', run: activate },
  { key: 'Enter', run: continueList },
];
