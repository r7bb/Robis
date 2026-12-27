import type { Line, Range, Text } from '@codemirror/state';
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import { codeStateAt, echoesTitle, fenceLineNumbers, shapeOf } from '../editor-lines.ts';
import { type Inline, parseInline, plainText } from '../inline-marks.ts';
import { editorHost, issuePrefixes } from './editor-host.ts';
import { BulletWidget, CheckboxWidget, IssueChipWidget, RuleWidget } from './widgets.ts';

/**
 * The document drawn as it reads while it is written: headings at heading
 * size, bullets, checkboxes, quotes, code, links and issue chips. The
 * Markdown marks are tucked away on every line but the one being edited,
 * where they show (quietly) so they can be changed. Only the lines on
 * screen are drawn, so a long document stays quick; which lines are code
 * is kept as a list of fence lines, found again only when the text changes.
 */

type Out = Range<Decoration>[];
type Context = { active: boolean; prefixes: ReadonlySet<string>; hint: string; out: Out };

const hidden = Decoration.replace({});
const markClass = Decoration.mark({ class: 'cm-md-mark' });
const mark = (className: string) => Decoration.mark({ class: className });
const STRONG = mark('cm-md-strong');
const EM = mark('cm-md-em');
const CODE = mark('cm-md-code');
const ISSUE = mark('cm-md-issue');
const BULLET = Decoration.replace({ widget: new BulletWidget() });
const RULE = Decoration.replace({ widget: new RuleWidget() });

function fencesOf(doc: Text): number[] {
  return fenceLineNumbers(doc.iterLines());
}

/** The lines a caret or selection is on, while the editor has focus; none without it. */
function activeLines(view: EditorView): Set<number> {
  const lines = new Set<number>();
  if (!view.hasFocus) return lines;
  const { doc, selection } = view.state;
  for (const range of selection.ranges) {
    for (let at = doc.lineAt(range.from).number; at <= doc.lineAt(range.to).number; at += 1) {
      lines.add(at);
    }
  }
  return lines;
}

/** A mark's characters: tucked away, or shown quietly on the line being edited. */
function marks(from: number, to: number, context: Context) {
  if (from >= to) return;
  context.out.push((context.active ? markClass : hidden).range(from, to));
}

function lineClass(line: Line, className: string, out: Out, attributes?: Record<string, string>) {
  out.push(Decoration.line({ class: className, attributes }).range(line.from));
}

function drawInline(pieces: readonly Inline[], context: Context) {
  for (const piece of pieces) {
    switch (piece.kind) {
      case 'text':
        break;
      case 'strong':
      case 'em':
        context.out.push((piece.kind === 'strong' ? STRONG : EM).range(piece.from, piece.to));
        marks(piece.from, piece.from + piece.marks, context);
        marks(piece.to - piece.marks, piece.to, context);
        drawInline(piece.children, context);
        break;
      case 'code':
        context.out.push(CODE.range(piece.from, piece.to));
        marks(piece.from, piece.from + 1, context);
        marks(piece.to - 1, piece.to, context);
        break;
      case 'link':
        context.out.push(linkMark(piece.href, context.hint).range(piece.labelFrom, piece.labelTo));
        marks(piece.from, piece.labelFrom, context);
        marks(piece.labelTo, piece.to, context);
        drawInline(piece.children, context);
        break;
      case 'url':
        context.out.push(linkMark(piece.href, context.hint).range(piece.from, piece.to));
        break;
      case 'issue':
        context.out.push(
          context.active
            ? ISSUE.range(piece.from, piece.to)
            : Decoration.replace({ widget: new IssueChipWidget(piece.key) }).range(
                piece.from,
                piece.to,
              ),
        );
        break;
    }
  }
}

/** A link's words; one that may open carries its address for Cmd or Ctrl click. */
function linkMark(href: string | null, hint: string) {
  return href
    ? Decoration.mark({ class: 'cm-md-link', attributes: { 'data-href': href, title: hint } })
    : mark('cm-md-link cm-md-link-unsafe');
}

/** Draw one line that is not code; `from` is where its words start after any marker. */
function drawLine(line: Line, context: Context, isFirst: boolean, title: string | null) {
  const { out, active } = context;
  if (isFirst && echoesTitle(line.text, title)) {
    lineClass(line, 'cm-md-echo', out);
    return;
  }
  const shape = shapeOf(line.text);
  let from = 0;
  switch (shape.kind) {
    case 'blank':
    case 'text':
    case 'echo':
    case 'fence':
    case 'code':
      break;
    case 'heading':
      lineClass(line, `cm-md-h${shape.level}`, out, { 'data-heading-level': String(shape.level) });
      marks(line.from, line.from + shape.contentFrom, context);
      from = shape.contentFrom;
      break;
    case 'bullet':
      lineClass(line, 'cm-md-li', out);
      if (!active) out.push(BULLET.range(line.from + shape.indent, line.from + shape.contentFrom));
      else marks(line.from + shape.indent, line.from + shape.contentFrom, context);
      from = shape.contentFrom;
      break;
    case 'ordered':
      lineClass(line, 'cm-md-li', out);
      out.push(markClass.range(line.from + shape.indent, line.from + shape.contentFrom));
      from = shape.contentFrom;
      break;
    case 'task':
      drawTask(line, shape, context);
      from = shape.contentFrom;
      break;
    case 'quote':
      lineClass(line, 'cm-md-quote', out);
      marks(line.from, line.from + shape.contentFrom, context);
      from = shape.contentFrom;
      break;
    case 'rule':
      if (active || line.length === 0) out.push(markClass.range(line.from, line.to));
      else out.push(RULE.range(line.from, line.to));
      return;
  }
  const pieces = parseInline(line.text.slice(from), context.prefixes, line.from + from);
  drawInline(pieces, context);
}

function drawTask(
  line: Line,
  shape: Extract<ReturnType<typeof shapeOf>, { kind: 'task' }>,
  context: Context,
) {
  lineClass(
    line,
    shape.checked ? 'cm-md-li cm-md-task cm-md-done' : 'cm-md-li cm-md-task',
    context.out,
  );
  const markerFrom = line.from + shape.indent;
  const markerTo = line.from + shape.contentFrom;
  if (context.active) {
    marks(markerFrom, markerTo, context);
    return;
  }
  const words = plainText(parseInline(line.text.slice(shape.contentFrom), context.prefixes));
  const widget = new CheckboxWidget(shape.checked, words);
  context.out.push(Decoration.replace({ widget }).range(markerFrom, markerTo));
}

function build(view: EditorView, fences: readonly number[]): DecorationSet {
  const { doc } = view.state;
  const prefixes = view.state.facet(issuePrefixes);
  const host = view.state.facet(editorHost);
  const title = host?.title ?? null;
  const hint = host?.words.openLink ?? '';
  const active = activeLines(view);
  const out: Out = [];
  let drawn = 0;
  for (const { from, to } of view.visibleRanges) {
    const last = doc.lineAt(to).number;
    for (let number = Math.max(doc.lineAt(from).number, drawn + 1); number <= last; number += 1) {
      const line = doc.line(number);
      const code = codeStateAt(fences, number);
      if (code) lineClass(line, code === 'fence' ? 'cm-md-fence' : 'cm-md-codeblock', out);
      else drawLine(line, { active: active.has(number), prefixes, hint, out }, number === 1, title);
      drawn = number;
    }
  }
  return Decoration.set(out, true);
}

/** Whether anything the drawing reads changed: the text, what is on screen, the caret, focus, keys. */
function needsDrawing(update: ViewUpdate): boolean {
  return (
    update.docChanged ||
    update.viewportChanged ||
    update.selectionSet ||
    update.focusChanged ||
    update.startState.facet(issuePrefixes) !== update.state.facet(issuePrefixes) ||
    update.startState.facet(editorHost) !== update.state.facet(editorHost)
  );
}

export const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    fences: number[];

    constructor(view: EditorView) {
      this.fences = fencesOf(view.state.doc);
      this.decorations = build(view, this.fences);
    }

    update(update: ViewUpdate) {
      if (update.docChanged) this.fences = fencesOf(update.state.doc);
      if (needsDrawing(update)) this.decorations = build(update.view, this.fences);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** Cmd or Ctrl and a press on a link opens it in a new tab; a plain press places the caret. */
export const linkClicks = EditorView.domEventHandlers({
  click(event) {
    if (!(event.metaKey || event.ctrlKey) || !(event.target instanceof Element)) return false;
    const href = event.target.closest('[data-href]')?.getAttribute('data-href');
    if (!href) return false;
    event.preventDefault();
    window.open(href, '_blank', 'noopener,noreferrer');
    return true;
  },
});
