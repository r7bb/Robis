'use client';

import { standardKeymap } from '@codemirror/commands';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, type KeyBinding, keymap, placeholder } from '@codemirror/view';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import * as Y from 'yjs';
import { markdownKeymap } from './editor-commands.ts';
import { type EditorHost, editorHost, issuePrefixes } from './editor-host.ts';
import { editorTheme } from './editor-theme.ts';
import { linkClicks, livePreview } from './live-preview.ts';
import { type SlashAt, slashAt } from './slash-menu.tsx';

/** What the page hears from the editor. */
export type EditorEvents = {
  /** The caret's place while the editor has focus; null when it leaves. */
  onCaret: (caret: number | null) => void;
  onFocus: (focused: boolean) => void;
  onSlash: (slash: SlashAt | null) => void;
};

/** The slash menu's keys, live only while it is open (they return false otherwise). */
export type MenuKeys = {
  move: (step: number) => boolean;
  choose: () => boolean;
  close: () => boolean;
};

type Options = {
  content: Y.Text | null;
  host: EditorHost;
  prefixes: ReadonlySet<string>;
  /** The editor's accessible name and, while the slash menu is open, what it points to. */
  attributes: Record<string, string>;
  placeholderText: string;
  events: RefObject<EditorEvents>;
  menu: RefObject<MenuKeys | null>;
};

/** Room kept above the caret for the frosted top bar and the formatting bar, in pixels. */
const TOOLBAR_ROOM = 56;

function stickyTop(view: EditorView): number {
  return Number.parseFloat(getComputedStyle(view.dom).getPropertyValue('--sticky-top')) || 0;
}

function menuKeys(menu: RefObject<MenuKeys | null>): KeyBinding[] {
  return [
    { key: 'ArrowDown', run: () => menu.current?.move(1) ?? false },
    { key: 'ArrowUp', run: () => menu.current?.move(-1) ?? false },
    { key: 'Enter', run: () => menu.current?.choose() ?? false },
    { key: 'Tab', run: () => menu.current?.choose() ?? false },
    { key: 'Escape', run: () => menu.current?.close() ?? false },
  ];
}

function listener(events: RefObject<EditorEvents>) {
  return EditorView.updateListener.of((update) => {
    if (!update.selectionSet && !update.focusChanged && !update.docChanged) return;
    const focused = update.view.hasFocus;
    if (update.focusChanged) events.current.onFocus(focused);
    events.current.onCaret(focused ? update.state.selection.main.head : null);
    events.current.onSlash(focused ? slashAt(update.state) : null);
  });
}

/**
 * A CodeMirror editor over the document's shared text (`y-codemirror.next`):
 * every edit goes straight into the Y.Text everyone shares, and edits from
 * others arrive as edits, so the caret stays put. Undo takes back only your
 * own edits. The stored text is the same Markdown as ever.
 */
export function useCodeMirror({
  content,
  host,
  prefixes,
  attributes,
  placeholderText,
  events,
  menu,
}: Options): { parent: RefObject<HTMLDivElement | null>; view: EditorView | null } {
  const parent = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<EditorView | null>(null);
  const parts = useRef({
    host: new Compartment(),
    prefixes: new Compartment(),
    attributes: new Compartment(),
    placeholder: new Compartment(),
  });
  // The latest values, for the editor made below without remaking it on each change.
  const latest = useRef({ host, prefixes, attributes, placeholderText });
  latest.current = { host, prefixes, attributes, placeholderText };

  useEffect(() => {
    const element = parent.current;
    if (!content || !element) return;
    const undoManager = new Y.UndoManager(content);
    const now = latest.current;
    const made = new EditorView({
      parent: element,
      state: EditorState.create({
        doc: content.toString(),
        extensions: [
          yCollab(content, null, { undoManager }),
          Prec.highest(keymap.of(menuKeys(menu))),
          keymap.of([...markdownKeymap, ...yUndoManagerKeymap, ...standardKeymap]),
          EditorView.lineWrapping,
          parts.current.host.of(editorHost.of(now.host)),
          parts.current.prefixes.of(issuePrefixes.of(now.prefixes)),
          parts.current.attributes.of(EditorView.contentAttributes.of(now.attributes)),
          parts.current.placeholder.of(placeholder(now.placeholderText)),
          EditorView.scrollMargins.of((editor) => ({ top: stickyTop(editor) + TOOLBAR_ROOM })),
          livePreview,
          linkClicks,
          editorTheme,
          listener(events),
        ],
      }),
    });
    setView(made);
    return () => {
      made.destroy();
      undoManager.destroy();
      setView(null);
    };
  }, [content, events, menu]);

  useEffect(() => {
    view?.dispatch({ effects: parts.current.host.reconfigure(editorHost.of(host)) });
  }, [view, host]);
  useEffect(() => {
    view?.dispatch({ effects: parts.current.prefixes.reconfigure(issuePrefixes.of(prefixes)) });
  }, [view, prefixes]);
  useEffect(() => {
    view?.dispatch({
      effects: parts.current.attributes.reconfigure(EditorView.contentAttributes.of(attributes)),
    });
  }, [view, attributes]);
  useEffect(() => {
    view?.dispatch({
      effects: parts.current.placeholder.reconfigure(placeholder(placeholderText)),
    });
  }, [view, placeholderText]);

  return { parent, view };
}
