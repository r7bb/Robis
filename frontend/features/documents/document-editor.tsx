'use client';

import type { EditorView } from '@codemirror/view';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useBoardPrefixes } from '../../lib/use-board-prefixes.ts';
import { type CardPlace, cardPlace } from '../chat/issue-hover-card.ts';
import { insertAt } from './editor/editor-commands.ts';
import { EditorToolbar } from './editor/editor-toolbar.tsx';
import { IssuePicker, PICKER_WIDTH } from './editor/issue-picker.tsx';
import { useKeyboardInset } from './editor/keyboard-inset.ts';
import {
  SLASH_LABELS,
  SLASH_LIST_ID,
  type SlashAt,
  SlashMenu,
  slashOptionId,
} from './editor/slash-menu.tsx';
import { type EditorEvents, type MenuKeys, useCodeMirror } from './editor/use-codemirror.ts';
import { useEditorHost } from './editor/use-editor-host.ts';
import { type SlashItem, slashInsertion, slashMatches } from './markdown-edits.ts';

/** The slash menu's width, to keep it on screen (`w-60`). */
const MENU_WIDTH = 240;

/** Where a popover goes beside the text at `pos`: under it, or over it near the bottom. */
function placeAt(view: EditorView, pos: number, width: number): CardPlace | null {
  const box = view.coordsAtPos(Math.min(pos, view.state.doc.length));
  if (!box) return null;
  const screen = window.visualViewport;
  return cardPlace(
    box,
    { width: screen?.width ?? window.innerWidth, height: screen?.height ?? window.innerHeight },
    width,
  );
}

const sameSlash = (a: SlashAt | null, b: SlashAt | null) =>
  a === b || (!!a && !!b && a.from === b.from && a.to === b.to && a.query === b.query);

/**
 * The document's words, as everyone edits them: a writing surface that
 * reads as the finished page (headings, lists, checklists, links, quotes,
 * code and issue chips) while the text underneath stays the Markdown it
 * always was, shared live with everyone in the document. A bar of tools
 * above it (above the keyboard on a phone) and a `/` menu at the start of
 * a line put the same things in by hand.
 */
export function DocumentEditor({
  content,
  workspaceId,
  title,
  viewRef,
  onCaret,
}: {
  /** The shared text; null until the document is open. */
  content: Y.Text | null;
  workspaceId: string;
  /** The title shown above, so a first line that only repeats it reads quietly. */
  title: string | null;
  /** The editor, for the contents to move the caret to a heading. */
  viewRef: RefObject<EditorView | null>;
  onCaret: (caret: number | null) => void;
}) {
  const { t } = useT();
  const host = useEditorHost(workspaceId, title);
  const prefixes = useBoardPrefixes(workspaceId);
  const [focused, setFocused] = useState(false);
  const [slash, setSlash] = useState<SlashAt | null>(null);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [picker, setPicker] = useState<{ from: number; to: number; place: CardPlace } | null>(null);
  const inset = useKeyboardInset(focused);

  const wordsOf = (item: SlashItem) => t(SLASH_LABELS[item]);
  const items = slash ? slashMatches(slash.query, wordsOf) : [];
  const menuOpen = slash !== null && slash.from !== dismissed && items.length > 0 && !picker;

  const events = useRef<EditorEvents>({ onCaret, onFocus: setFocused, onSlash: () => {} });
  events.current = {
    onCaret,
    onFocus: setFocused,
    onSlash: (next) => {
      setSlash((was) => (sameSlash(was, next) ? was : next));
      if (!next) setDismissed(null);
      if (next?.query !== slash?.query) setActive(0);
    },
  };
  const menu = useRef<MenuKeys | null>(null);

  const label = t('doc.contentLabel');
  const attributes = useMemo<Record<string, string>>(
    () => ({
      'aria-label': label,
      spellcheck: 'true',
      autocorrect: 'on',
      autocapitalize: 'sentences',
      ...(menuOpen
        ? {
            'aria-autocomplete': 'list',
            'aria-controls': SLASH_LIST_ID,
            'aria-activedescendant': slashOptionId(active),
          }
        : {}),
    }),
    [label, menuOpen, active],
  );

  const { parent, view } = useCodeMirror({
    content,
    host,
    prefixes,
    attributes,
    placeholderText: t('doc.placeholder'),
    events,
    menu,
  });

  useEffect(() => {
    viewRef.current = view;
    return () => {
      viewRef.current = null;
    };
  }, [view, viewRef]);

  function openPicker(from: number, to: number) {
    if (!view) return;
    const place = placeAt(view, from, PICKER_WIDTH);
    if (place) setPicker({ from, to, place });
  }

  function choose(item: SlashItem) {
    if (!view || !slash) return;
    if (item === 'issue') return openPicker(slash.from, slash.to);
    const { text, caret } = slashInsertion(item);
    insertAt(view, slash.from, slash.to, text, caret);
  }

  // The menu's keys work only while it is open; otherwise the editor's own run.
  useEffect(() => {
    menu.current = menuOpen
      ? {
          move: (step) => {
            setActive((at) => (at + step + items.length) % items.length);
            return true;
          },
          choose: () => {
            const item = items[active];
            if (item) choose(item);
            return true;
          },
          close: () => {
            setDismissed(slash?.from ?? null);
            return true;
          },
        }
      : null;
  });

  const menuPlace = menuOpen && view ? placeAt(view, slash.from, MENU_WIDTH) : null;
  // On a phone with the keyboard up, the tools sit just above it.
  const aboveKeyboard = focused && inset > 0;

  return (
    <div
      data-print-hide=""
      data-document-editor=""
      className="mt-6 rounded-xl border border-line/70 bg-raised text-content shadow-card transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/60"
    >
      {/* Holds the tools' place in the page, so the text does not jump when they move above a keyboard. */}
      <div
        className={
          aboveKeyboard
            ? 'h-11'
            : 'sticky top-[var(--sticky-top,0px)] z-10 rounded-t-xl border-b border-line/60 bg-raised/95 backdrop-blur'
        }
      >
        <div
          style={aboveKeyboard ? { bottom: inset } : undefined}
          className={
            aboveKeyboard
              ? 'fixed inset-x-0 z-40 border-t border-line/70 bg-raised/95 backdrop-blur'
              : undefined
          }
        >
          <EditorToolbar
            view={view}
            onIssue={() => {
              if (!view) return;
              const { from, to } = view.state.selection.main;
              openPicker(from, to);
            }}
          />
        </div>
      </div>
      <div ref={parent} className="min-h-[28rem] min-w-0 sm:min-h-[36rem]" />
      {menuOpen && menuPlace ? (
        <SlashMenu
          items={items}
          active={Math.min(active, items.length - 1)}
          place={menuPlace}
          label={t('doc.editor.insert')}
          wordsOf={wordsOf}
          onChoose={choose}
        />
      ) : null}
      {picker && view ? (
        <IssuePicker
          workspaceId={workspaceId}
          place={picker.place}
          onPick={(key) => {
            const end = view.state.doc.length;
            insertAt(view, Math.min(picker.from, end), Math.min(picker.to, end), `${key} `);
            setPicker(null);
          }}
          onClose={(refocus) => {
            setPicker(null);
            if (refocus) view.focus();
          }}
        />
      ) : null}
    </div>
  );
}
