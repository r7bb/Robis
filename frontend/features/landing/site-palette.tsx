'use client';

import { ArrowUpRightIcon, MagnifyingGlassIcon } from '@phosphor-icons/react';
import { useRouter } from 'next/navigation';
import { type KeyboardEvent, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { Kbd, useModKey } from '../../components/ui/kbd.tsx';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import {
  opensSitePalette,
  routeFor,
  SITE_ITEMS,
  type SiteItem,
  searchSite,
} from './site-search.ts';

/**
 * The public pages' palette: one field and a list over the page, finding
 * the pages, the parts of Robis, the landing's questions and what shipped
 * lately (`site-search.ts`). All of it is already on the site, so nothing
 * is fetched and nobody has to be signed in.
 *
 * It opens with Cmd K or Ctrl K, with a slash when focus is not in a field,
 * and from the keycap in the header. It answers to the keys the app's own
 * palette does (`command-palette.tsx`): arrows move, Enter goes, Escape
 * closes and puts focus back where it was. The field is a combobox and the
 * list its listbox, so a screen reader hears the result the arrows land on
 * while focus stays in the field.
 */
export function SiteSearch({ dark = false }: { dark?: boolean }) {
  const [open, setOpen] = useState(false);
  const mod = useModKey();

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.repeat || event.defaultPrevented || event.isComposing) return;
      if (!opensSitePalette(event, isEditable(event.target))) return;
      // Ahead of the browser's own: Ctrl K jumps to its search bar, a slash to quick find.
      event.preventDefault();
      setOpen((was) => !was);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const tone = dark
    ? 'border-[rgb(250_250_248/0.2)] text-[rgb(250_250_248/0.86)] hover:border-[rgb(250_250_248/0.45)] hover:text-[rgb(250_250_248)]'
    : 'border-content/15 text-muted hover:border-content/35 hover:text-content';

  return (
    <>
      {/* From a large screen up: below it the header has no room, and a phone has no keyboard to open it. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K /"
        className={`hidden h-9 shrink-0 items-center gap-1.5 rounded-full border pl-2.5 pr-2 transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft lg:inline-flex ${tone}`}
      >
        <MagnifyingGlassIcon aria-hidden="true" weight="bold" className="size-3.5" />
        <span className="sr-only">Search the site</span>
        <span aria-hidden="true" className="text-xs font-medium">
          <kbd className="font-sans">{mod === '⌘' ? '⌘K' : 'Ctrl K'}</kbd>
        </span>
      </button>
      {open ? <SitePalette onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** A field, or anything else the person is typing into, where a slash is typed rather than taken. */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

function SitePalette({ onClose }: { onClose: () => void }) {
  const { leave, dialogProps } = useModalDialog(onClose);
  const router = useRouter();
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const sections = searchSite(SITE_ITEMS, query);
  const items = sections.flatMap((section) => section.items);
  const current = Math.min(active, Math.max(items.length - 1, 0));
  const optionId = (index: number) => `${listId}-${index}`;

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  function go(item: SiteItem | undefined) {
    if (!item) return;
    const route = routeFor(item.href, window.location);
    // While the press still counts as one, or the browser may hold the tab back.
    if (route.kind === 'external') {
      window.open(route.href, '_blank', 'noopener,noreferrer');
      onClose();
      return;
    }
    onClose();
    // Once the palette is gone and focus is back, so the page can move it.
    requestAnimationFrame(() => {
      if (route.kind === 'push') router.push(route.href);
      else if (route.kind === 'top') window.scrollTo({ top: 0 });
      else if (route.kind === 'hash') window.location.hash = route.hash;
      else {
        // The address has it already, so the browser would do nothing: do what it would.
        document.getElementById(route.hash.slice(1))?.scrollIntoView({ block: 'start' });
        window.dispatchEvent(new HashChangeEvent('hashchange'));
      }
    });
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    // Handled here rather than left to the dialog's cancel, which Chrome
    // lets through unprevented on a second Escape with no typing between.
    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
      return;
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && items.length > 0) {
      event.preventDefault();
      setActive((current + step + items.length) % items.length);
    } else if (event.key === 'Home' && items.length > 0 && query === '') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End' && items.length > 0 && query === '') {
      event.preventDefault();
      setActive(items.length - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(items[current]);
    }
  }

  return (
    <dialog
      {...dialogProps}
      aria-label="Search the site"
      // A press on the backdrop, outside the panel, closes it.
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      className="palette m-0 mx-auto mt-[12vh] w-[min(38rem,calc(100%-2rem))] overflow-hidden whitespace-normal text-left rounded-2xl border border-content/10 bg-raised p-0 text-content shadow-2xl backdrop:bg-black/40 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center gap-2.5 border-b border-content/10 px-4">
        <MagnifyingGlassIcon
          aria-hidden="true"
          weight="bold"
          className="size-4 shrink-0 text-faint"
        />
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items.length > 0 ? optionId(current) : undefined}
          aria-label="Search the site"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
          placeholder="Search pages, parts, questions and what shipped"
          className="h-12 min-w-0 flex-1 text-ellipsis bg-transparent text-[0.9375rem] text-content outline-none placeholder:text-faint"
        />
      </div>

      <ResultList
        listRef={listRef}
        listId={listId}
        sections={sections}
        current={current}
        optionId={optionId}
        onPoint={setActive}
        onChoose={go}
      />
      {items.length === 0 ? (
        <p className="px-4 pb-8 pt-6 text-center text-sm text-muted">
          Nothing matches “{query.trim()}”.
        </p>
      ) : null}

      {/* Always on the page, so a change of count is announced. */}
      <p className="sr-only" aria-live="polite">
        {`${items.length} ${items.length === 1 ? 'result' : 'results'}`}
      </p>

      <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-content/10 px-4 py-2 text-[0.6875rem] text-muted [@media(pointer:coarse)]:hidden">
        <span className="flex items-center gap-1">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1">
          <Kbd>↵</Kbd> to go
        </span>
        <span className="flex items-center gap-1">
          <Kbd>Esc</Kbd> to close
        </span>
      </footer>
    </dialog>
  );
}

/** The results by group, as one listbox whose options the field points at. */
function ResultList({
  listRef,
  listId,
  sections,
  current,
  optionId,
  onPoint,
  onChoose,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  listId: string;
  sections: ReturnType<typeof searchSite>;
  current: number;
  optionId: (index: number) => string;
  onPoint: (index: number) => void;
  onChoose: (item: SiteItem) => void;
}) {
  let index = -1;
  return (
    <div
      ref={listRef}
      id={listId}
      role="listbox"
      aria-label="Results"
      className="max-h-[min(26rem,58vh)] overflow-y-auto overscroll-contain p-2 empty:hidden"
    >
      {sections.map((section) => (
        // biome-ignore lint/a11y/useSemanticElements: options in a listbox are grouped by role="group"; a fieldset groups form controls.
        <div key={section.group} role="group" aria-label={section.group} className="pb-1">
          <p
            aria-hidden="true"
            className="px-2.5 pb-1 pt-2 text-[0.6875rem] font-medium text-muted"
          >
            {section.group}
          </p>
          {section.items.map((item) => {
            index += 1;
            const at = index;
            return (
              <Result
                key={item.id}
                id={optionId(at)}
                index={at}
                item={item}
                selected={at === current}
                onPoint={() => onPoint(at)}
                onChoose={() => onChoose(item)}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Result({
  id,
  index,
  item,
  selected,
  onPoint,
  onChoose,
}: {
  id: string;
  index: number;
  item: SiteItem;
  selected: boolean;
  onPoint: () => void;
  onChoose: () => void;
}) {
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: keys are the combobox field's (aria-activedescendant); this click is for pointers.
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={selected}
      data-index={index}
      onMouseMove={selected ? undefined : onPoint}
      // Keep focus in the field, where the keys are handled.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onChoose}
      className={`relative flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm text-content transition-colors duration-100 ${
        selected ? 'bg-tint-lime/45' : ''
      }`}
    >
      <span className="min-w-0 flex-1 truncate">{item.title}</span>
      {item.hint ? <span className="shrink-0 text-xs text-muted">{item.hint}</span> : null}
      {item.external ? (
        <>
          <ArrowUpRightIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" />
          <span className="sr-only">(opens in a new tab)</span>
        </>
      ) : null}
    </div>
  );
}
