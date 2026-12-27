'use client';

import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useCallback,
  useId,
  useState,
} from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import {
  activeFilterWord,
  type FilterChoice,
  type FilterWord,
  insertFilterValue,
  matchingChoices,
} from './filter-suggest-model.ts';
import type { FilterChoices } from './use-filter-choices.ts';

const LIST_LABEL: Record<FilterWord['of'], MessageKey> = {
  person: 'searchFilters.people',
  room: 'searchFilters.rooms',
  board: 'searchFilters.boards',
};

/** What the search field takes while suggestions are open: it is a combobox. */
type ComboboxProps = {
  role: 'combobox';
  'aria-autocomplete': 'list';
  'aria-expanded': boolean;
  'aria-controls'?: string;
  'aria-activedescendant'?: string;
};

/**
 * Suggests what a filter names while it is typed in `field` (after
 * `from:@`, `assignee:@`, `in:#`, `on:`): a short list by the field, chosen
 * with the arrow keys and Enter or Tab, or a click; Escape puts it away.
 * Focus stays in the field throughout.
 */
export function useFilterSuggest({
  field,
  value,
  onChange,
  choices,
}: {
  field: RefObject<HTMLInputElement | null>;
  value: string;
  onChange: (next: string) => void;
  choices: FilterChoices;
}): {
  /** Call as the text or the caret moves. */
  track: () => void;
  /** Put the list away, as when the field loses focus. */
  close: () => void;
  /** True when it took the key. */
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => boolean;
  menu: ReactNode;
  combobox: ComboboxProps;
} {
  const { t } = useT();
  const listId = useId();
  const [word, setWord] = useState<FilterWord | null>(null);
  const [index, setIndex] = useState(0);
  const found = word ? matchingChoices(choices[word.of], word.query) : [];
  const open = word !== null && found.length > 0;
  // Kept on a choice that is there, though the list shrank while open.
  const active = Math.min(index, Math.max(found.length - 1, 0));

  const track = useCallback(() => {
    const element = field.current;
    if (!element) return;
    setWord(activeFilterWord(element.value, element.selectionStart ?? element.value.length));
    setIndex(0);
  }, [field]);

  const close = useCallback(() => setWord(null), []);

  function choose(choice: FilterChoice) {
    if (!word) return;
    const { text, caret } = insertFilterValue(value, word, choice.value);
    onChange(text);
    setWord(null);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(caret, caret);
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): boolean {
    if (!open || event.nativeEvent.isComposing) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setIndex((active + step + found.length) % found.length);
      return true;
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      choose(found[active] ?? found[0]!);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setWord(null);
      return true;
    }
    return false;
  }

  const menu =
    open && word ? (
      <div
        id={listId}
        role="listbox"
        aria-label={t(LIST_LABEL[word.of])}
        // Above the field on a phone, where the box sits at the foot of the screen.
        className="absolute inset-x-0 bottom-full z-30 mb-1 overflow-hidden rounded-lg border border-line bg-raised py-1 shadow-pop md:bottom-auto md:top-full md:mb-0 md:mt-1"
      >
        {found.map((choice, at) => (
          <div
            key={choice.id}
            id={`${listId}-${at}`}
            role="option"
            aria-selected={at === active}
            tabIndex={-1}
            // Chosen on press, before the field loses focus to the click.
            onMouseDown={(event) => {
              event.preventDefault();
              choose(choice);
            }}
            onMouseEnter={() => setIndex(at)}
            className={`flex min-h-9 cursor-pointer items-center gap-2 px-3 py-1.5 text-sm ${
              at === active ? 'bg-surface text-content' : 'text-muted'
            }`}
          >
            <span className="min-w-0 truncate text-content">{choice.label}</span>
            {choice.detail ? (
              <span className="ml-auto shrink-0 truncate pl-2 text-xs text-faint">
                {choice.detail}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    ) : null;

  return {
    track,
    close,
    onKeyDown,
    menu,
    combobox: {
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': open,
      ...(open ? { 'aria-controls': listId, 'aria-activedescendant': `${listId}-${active}` } : {}),
    },
  };
}
