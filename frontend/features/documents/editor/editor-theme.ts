import { EditorView } from '@codemirror/view';

/**
 * How the document editor looks, in the app's own colours (the theme's
 * variables, so light and dark follow the workspace). Body text keeps the
 * size and measure the editor always had; headings grow, marks stay quiet,
 * and nothing moves on its own, so there is nothing for reduced motion to
 * turn off.
 */

/** The app's own mono, as `.font-mono` reads it (globals.css). */
const MONO =
  'var(--font-geist-mono, ui-monospace), ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';

const colour = (name: string, alpha?: number) =>
  alpha === undefined ? `rgb(var(--${name}))` : `rgb(var(--${name}) / ${alpha})`;

export const editorTheme = EditorView.theme({
  '&': { color: colour('content'), backgroundColor: 'transparent', fontSize: '16px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'inherit', lineHeight: '1.75rem' },
  '.cm-content': {
    padding: '1rem',
    caretColor: colour('content'),
    minHeight: '26rem',
  },
  '.cm-line': { padding: '0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: colour('content'), borderLeftWidth: '2px' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': {
    backgroundColor: `${colour('accent', 0.3)} !important`,
  },
  '.cm-placeholder': { color: colour('faint') },

  '.cm-md-h1': { fontSize: '1.6em', fontWeight: '650', lineHeight: '1.3', paddingTop: '0.6em' },
  '.cm-md-h2': { fontSize: '1.3em', fontWeight: '650', lineHeight: '1.35', paddingTop: '0.5em' },
  '.cm-md-h3': { fontSize: '1.1em', fontWeight: '650', paddingTop: '0.35em' },
  '.cm-md-echo': { color: colour('muted') },
  '.cm-md-mark': { color: colour('faint'), fontWeight: '400', fontStyle: 'normal' },
  '.cm-md-strong': { fontWeight: '650' },
  '.cm-md-em': { fontStyle: 'italic' },
  '.cm-md-code': {
    fontFamily: MONO,
    fontSize: '0.88em',
    backgroundColor: colour('surface'),
    borderRadius: '4px',
    padding: '0.1em 0.25em',
  },
  '.cm-md-link': {
    color: colour('accent-soft'),
    textDecoration: 'underline',
    textDecorationColor: colour('accent-soft', 0.4),
    textUnderlineOffset: '2px',
  },
  '.cm-md-link-unsafe': { color: colour('muted'), textDecorationStyle: 'dotted' },
  '.cm-md-issue': { fontFamily: MONO, fontSize: '0.9em' },
  '.cm-md-quote': {
    borderLeft: `3px solid ${colour('border')}`,
    paddingLeft: '0.75rem !important',
    color: colour('muted'),
  },
  '.cm-md-bullet': {
    display: 'inline-block',
    width: '1.25em',
    color: colour('muted'),
    textAlign: 'center',
  },
  '.cm-md-box': {
    width: '1rem',
    height: '1rem',
    margin: '0 0.4em 0 0.1em',
    verticalAlign: '-0.15em',
    accentColor: colour('accent'),
    cursor: 'pointer',
  },
  '.cm-md-done': { color: colour('muted'), textDecoration: 'line-through' },
  '.cm-md-rule': {
    display: 'inline-block',
    width: '100%',
    height: '1px',
    verticalAlign: 'middle',
    backgroundColor: colour('border'),
  },
  '.cm-md-fence': {
    fontFamily: MONO,
    fontSize: '0.85em',
    color: colour('faint'),
  },
  '.cm-md-codeblock': {
    fontFamily: MONO,
    fontSize: '0.88em',
    backgroundColor: colour('surface', 0.7),
    paddingLeft: '0.75rem !important',
  },
  '.cm-md-chip': {
    display: 'inline-flex',
    maxWidth: '100%',
    alignItems: 'baseline',
    gap: '0.35em',
    borderRadius: '6px',
    padding: '0 0.4em',
    backgroundColor: colour('accent', 0.15),
    color: colour('accent-soft'),
    textDecoration: 'none',
    cursor: 'pointer',
    verticalAlign: 'baseline',
  },
  '.cm-md-chip:hover': { backgroundColor: colour('accent', 0.25) },
  '.cm-md-chip-key': {
    fontFamily: MONO,
    fontSize: '0.85em',
    flexShrink: '0',
  },
  '.cm-md-chip-title': {
    color: colour('content'),
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    maxWidth: '18em',
  },
  '.cm-md-chip-gone': {
    backgroundColor: 'transparent',
    color: colour('faint'),
    textDecoration: 'line-through',
  },
  '@media (min-width: 640px)': {
    '&': { fontSize: '15px' },
    '.cm-content': { padding: '1.5rem 1.75rem', minHeight: '34rem' },
  },
});
