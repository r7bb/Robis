'use client';

import type { Command, EditorView } from '@codemirror/view';
import {
  CodeBlockIcon,
  HashIcon,
  LinkSimpleIcon,
  ListBulletsIcon,
  ListChecksIcon,
  ListNumbersIcon,
  MinusIcon,
  QuotesIcon,
  TextBIcon,
  TextHOneIcon,
  TextHTwoIcon,
  TextItalicIcon,
} from '@phosphor-icons/react';
import {
  type ComponentType,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useState,
} from 'react';
import { useModKey } from '../../../components/ui/kbd.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { slashInsertion } from '../markdown-edits.ts';
import { insertAt, insertLink, setKind, wrap } from './editor-commands.ts';
import { roveTo, shortcutText } from './toolbar-keys.ts';

type Tool = {
  id: string;
  label: MessageKey;
  Icon: ComponentType<{ size?: number; weight?: 'regular' | 'bold'; 'aria-hidden'?: boolean }>;
  /** The keys, after the modifier: `B`, or `⇧8` with Shift. */
  keys?: { key: string; shift?: boolean };
  run: Command | 'issue';
};

/** Put a slash item's words in at the start of the caret's line. */
function blockAtLine(item: 'divider' | 'code'): Command {
  return (view) => {
    const line = view.state.doc.lineAt(view.state.selection.main.head);
    const { text, caret } = slashInsertion(item);
    const lead = line.length > 0 ? '\n' : '';
    insertAt(view, line.to, line.to, `${lead}${text}`, lead.length + caret);
    return true;
  };
}

const TOOLS: readonly Tool[] = [
  { id: 'h1', label: 'doc.editor.h1', Icon: TextHOneIcon, run: setKind('h1') },
  { id: 'h2', label: 'doc.editor.h2', Icon: TextHTwoIcon, run: setKind('h2') },
  { id: 'bold', label: 'doc.editor.bold', Icon: TextBIcon, keys: { key: 'B' }, run: wrap('**') },
  {
    id: 'italic',
    label: 'doc.editor.italic',
    Icon: TextItalicIcon,
    keys: { key: 'I' },
    run: wrap('*'),
  },
  {
    id: 'link',
    label: 'doc.editor.link',
    Icon: LinkSimpleIcon,
    keys: { key: 'K' },
    run: insertLink,
  },
  {
    id: 'bullet',
    label: 'doc.editor.bullet',
    Icon: ListBulletsIcon,
    keys: { key: '8', shift: true },
    run: setKind('bullet'),
  },
  {
    id: 'ordered',
    label: 'doc.editor.ordered',
    Icon: ListNumbersIcon,
    keys: { key: '7', shift: true },
    run: setKind('ordered'),
  },
  {
    id: 'task',
    label: 'doc.editor.task',
    Icon: ListChecksIcon,
    keys: { key: '9', shift: true },
    run: setKind('task'),
  },
  { id: 'quote', label: 'doc.editor.quote', Icon: QuotesIcon, run: setKind('quote') },
  { id: 'code', label: 'doc.editor.code', Icon: CodeBlockIcon, run: blockAtLine('code') },
  { id: 'divider', label: 'doc.editor.divider', Icon: MinusIcon, run: blockAtLine('divider') },
  { id: 'issue', label: 'doc.editor.issue', Icon: HashIcon, run: 'issue' },
];

/** Pressed, a tool leaves the focus (and a phone's keyboard) in the text. */
const keepFocus = (event: ReactPointerEvent | React.MouseEvent) => event.preventDefault();

/**
 * The formatting bar: headings, bold, italic, a link, lists, a checklist,
 * a quote, code, a divider and an issue. Each tool is one edit, and the
 * caret stays in the text. On a phone it scrolls sideways within itself,
 * never the page.
 */
export function EditorToolbar({ view, onIssue }: { view: EditorView | null; onIssue: () => void }) {
  const { t } = useT();
  const mod = useModKey();
  // One Tab stop for the whole bar; the arrows move along it (a toolbar's own keys).
  const [current, setCurrent] = useState(0);

  function rove(event: KeyboardEvent<HTMLDivElement>) {
    const next = roveTo(event.key, current, TOOLS.length);
    if (next === null) return;
    event.preventDefault();
    setCurrent(next);
    event.currentTarget.querySelectorAll('button')[next]?.focus();
  }

  return (
    <div
      role="toolbar"
      aria-label={t('doc.editor.toolbar')}
      aria-orientation="horizontal"
      onKeyDown={rove}
      className="flex min-w-0 gap-0.5 overflow-x-auto overscroll-x-contain px-1.5 py-1 [scrollbar-width:none]"
    >
      {TOOLS.map(({ id, label, Icon, keys, run }, index) => {
        const words = t(label);
        const shortcut = keys ? shortcutText(mod, keys) : null;
        return (
          <button
            key={id}
            type="button"
            disabled={!view}
            data-editor-tool={id}
            tabIndex={index === current ? 0 : -1}
            onFocus={() => setCurrent(index)}
            aria-label={words}
            aria-keyshortcuts={
              keys
                ? `${mod === '⌘' ? 'Meta' : 'Control'}+${keys.shift ? 'Shift+' : ''}${keys.key}`
                : undefined
            }
            title={shortcut ? t('doc.editor.withKeys', { action: words, keys: shortcut }) : words}
            onPointerDown={keepFocus}
            onMouseDown={keepFocus}
            onClick={() => {
              if (!view) return;
              if (run === 'issue') onIssue();
              else {
                run(view);
                view.focus();
              }
            }}
            className="grid size-9 shrink-0 place-items-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40 sm:size-8"
          >
            <Icon size={18} weight="bold" aria-hidden />
          </button>
        );
      })}
    </div>
  );
}
