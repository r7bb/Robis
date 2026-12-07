'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useId,
  useState,
} from 'react';
import {
  activeShortcode,
  closedShortcode,
  type EmojiChoice,
  insertEmoji,
  matchingEmoji,
  type Shortcode,
} from './emoji-suggest-model.ts';

/**
 * Suggests emoji while a `:word` is being written in `field`, as Slack and
 * GitHub do: a short list, chosen with the arrow keys and Enter or Tab, or
 * a click; Escape puts it away. A whole `:name:` typed out turns into its
 * emoji on the closing colon.
 *
 * `above` opens the list over the box, for a box at the foot of the screen.
 */
export function useEmojiSuggest({
  field,
  value,
  onChange,
  above = false,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (next: string) => void;
  above?: boolean;
}): {
  /** Call as the text or the caret moves. */
  track: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  menu: ReactNode;
  /** For the field's aria attributes while the list is open. */
  field: { 'aria-controls'?: string; 'aria-activedescendant'?: string };
} {
  const listId = useId();
  const [code, setCode] = useState<Shortcode | null>(null);
  const [index, setIndex] = useState(0);
  const found = code ? matchingEmoji(code.query) : [];
  const open = code !== null && found.length > 0;

  const placeCaret = useCallback(
    (caret: number) =>
      requestAnimationFrame(() => {
        field.current?.focus();
        field.current?.setSelectionRange(caret, caret);
      }),
    [field],
  );

  const track = useCallback(() => {
    const element = field.current;
    if (!element) return;
    const caret = element.selectionStart ?? element.value.length;
    const closed = closedShortcode(element.value, caret);
    if (closed) {
      onChange(closed.text);
      setCode(null);
      placeCaret(closed.caret);
      return;
    }
    setCode(activeShortcode(element.value, caret));
    setIndex(0);
  }, [field, onChange, placeCaret]);

  function choose(choice: EmojiChoice) {
    if (!code) return;
    const next = insertEmoji(value, code, choice.emoji);
    onChange(next.text);
    setCode(null);
    placeCaret(next.caret);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((at) => (at + step + found.length) % found.length);
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      choose(found[index] ?? found[0]!);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setCode(null);
      return true;
    }
    return false;
  }

  const menu = open ? (
    <div
      id={listId}
      role="listbox"
      aria-label="Emoji"
      className={`absolute left-3 right-3 z-30 overflow-hidden rounded-lg border border-line bg-raised py-1 shadow-xl sm:right-auto sm:min-w-56 ${
        above ? 'bottom-full mb-1' : 'top-full mt-1'
      }`}
    >
      {found.map((choice, at) => (
        <div
          key={choice.emoji}
          id={`${listId}-${at}`}
          role="option"
          aria-selected={at === index}
          // Focus stays in the field (aria-activedescendant); never a Tab stop.
          tabIndex={-1}
          // Chosen on press, before the field loses focus to the click.
          onMouseDown={(event) => {
            event.preventDefault();
            choose(choice);
          }}
          onMouseEnter={() => setIndex(at)}
          className={`flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
            at === index ? 'bg-surface text-content' : 'text-muted'
          }`}
        >
          <span aria-hidden="true" className="text-base leading-none">
            {choice.emoji}
          </span>
          <span className="truncate">:{choice.name}:</span>
        </div>
      ))}
    </div>
  ) : null;

  return {
    track,
    onKeyDown,
    menu,
    field: open ? { 'aria-controls': listId, 'aria-activedescendant': `${listId}-${index}` } : {},
  };
}
