'use client';

import type { Role } from '@robis/shared';
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { Kbd } from '../../components/ui/kbd.tsx';
import {
  allowedCommands,
  arrangeCommands,
  type Command,
  rankCommands,
  yieldAsk,
} from '../../lib/commands.ts';
import { useLeaving } from '../../lib/use-leaving.ts';
import { useOpenSapha } from '../sapha/panel/sapha-panel-provider.tsx';
import { SaphaAnswer } from '../sapha/sapha-answer.tsx';
import { SaphaCard } from '../sapha/sapha-card.tsx';
import { type Proposal, type Question, useSaphaCommand } from '../sapha/use-sapha-command.ts';
import { usePaletteSources } from './use-palette-sources.ts';

/**
 * The command palette (C2): a modal over the page, one field and a list.
 * Typing narrows it; arrows move, Enter chooses, Escape steps back out of a
 * second list and then closes. A native <dialog> opened with showModal()
 * keeps focus inside and leaves the page behind it inert.
 *
 * The field is a combobox and the list its listbox, so a screen reader
 * hears the option the arrows land on while focus stays in the field.
 */
export function CommandPalette({
  workspaceId,
  role,
  pageCommands,
  onClose,
}: {
  workspaceId: string;
  role: Role | undefined;
  pageCommands: readonly Command[];
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  // Dismissed (Escape), it settles back up first; a chosen command closes
  // it at once, so whatever the command does is not kept waiting.
  const dismiss = useLeaving(dialogRef, onClose);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  // The lists opened on the way here: Change status… then its statuses.
  const [stack, setStack] = useState<readonly Command[]>([]);
  const [active, setActive] = useState(0);
  // A change Sapha read, waiting for a yes in place of the list.
  const [proposal, setProposal] = useState<Proposal | null>(null);
  // A request the browser cannot read goes to Sapha, the agent, in its panel.
  const openSapha = useOpenSapha();
  const askSapha = (words: string) => {
    onClose();
    openSapha?.({ ask: words });
  };
  // An issue Sapha is answering about, in place of the list.
  const [answering, setAnswering] = useState<Question | null>(null);
  const parent = stack.at(-1);
  const sapha = useSaphaCommand(
    workspaceId,
    parent ? '' : query,
    setProposal,
    askSapha,
    setAnswering,
  );

  const { local, found, searching } = usePaletteSources(
    workspaceId,
    parent ? '' : query,
    pageCommands.some((c) => c.id === 'new-issue'),
    pageCommands.some((c) => c.id === 'board-shortcuts'),
  );

  const sections = parent
    ? arrangeCommands(rankCommands(allowedCommands(parent.children ?? [], role), query), {
        browsing: false,
      })
    : arrangePalette(
        sapha,
        rankCommands(allowedCommands([...pageCommands, ...local], role), query),
        allowedCommands(found, role),
        role,
        query,
      );
  const items = sections.flatMap((section) => section.commands);
  const current = Math.min(active, Math.max(items.length - 1, 0));
  const optionId = (index: number) => `${listId}-${index}`;

  useOpenModal(dialogRef);

  useEffect(() => {
    listRef.current
      ?.querySelector(`[data-index="${current}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  function show(next: readonly Command[]) {
    setStack(next);
    setQuery('');
    setActive(0);
  }

  function choose(command: Command | undefined) {
    if (!command) return;
    if (command.children) return show([...stack, command]);
    if (command.keepOpen) return command.run?.();
    onClose();
    // Once the palette is gone and focus is back, so the command can move it.
    requestAnimationFrame(() => command.run?.());
  }

  /** Escape steps out of a second list before it closes the palette. */
  function back() {
    if (parent) show(stack.slice(0, -1));
    else dismiss();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    // Handled here rather than left to the dialog's cancel, which Chrome
    // lets through unprevented on a second Escape with no typing between.
    if (event.key === 'Escape') {
      event.preventDefault();
      return back();
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && items.length > 0) {
      event.preventDefault();
      setActive((current + step + items.length) % items.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      choose(items[current]);
    } else if (event.key === 'Backspace' && query === '' && parent) {
      event.preventDefault();
      show(stack.slice(0, -1));
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-label="Command palette"
      // Escape with focus off the field (it rarely is).
      onCancel={(event) => {
        event.preventDefault();
        back();
      }}
      // Only a close that left it closed: in development React mounts twice,
      // and the first unmount's close arrives after the second has reopened it.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      className="palette m-0 mx-auto mt-[12vh] w-[min(40rem,calc(100%-2rem))] overflow-hidden rounded-xl border border-line bg-raised p-0 text-content shadow-2xl backdrop:bg-black/55 backdrop:backdrop-blur-[2px]"
    >
      <div className="flex items-center gap-2 border-b border-line px-4">
        <SearchGlyph />
        {stack.map((step) => (
          <span
            key={step.id}
            className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-xs text-muted"
          >
            {step.title.replace(/…$/, '')}
          </span>
        ))}
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={items.length > 0 ? optionId(current) : undefined}
          aria-label={parent ? parent.title : 'Search or run a command'}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          autoComplete="off"
          spellCheck={false}
          placeholder={
            parent ? 'Choose…' : 'Search, run a command, or ask Sapha: move REL-4 to done…'
          }
          className="h-12 min-w-0 flex-1 text-ellipsis bg-transparent text-[15px] text-content outline-none placeholder:text-faint"
        />
      </div>

      <SaphaPane
        workspaceId={workspaceId}
        answering={answering}
        proposal={proposal}
        onBack={() => {
          setAnswering(null);
          setProposal(null);
        }}
        onClose={onClose}
      >
        <PaletteList
          listRef={listRef}
          listId={listId}
          sections={sections}
          current={current}
          optionId={optionId}
          onPoint={setActive}
          onChoose={choose}
          searching={searching}
          query={query}
        />
      </SaphaPane>

      {/* Always mounted, so a change of count is announced. */}
      <p className="sr-only" aria-live="polite">
        {searching ? 'Searching' : `${items.length} ${items.length === 1 ? 'result' : 'results'}`}
      </p>

      {/* Keys a touch screen does not have are not offered there. */}
      <footer
        className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-[11px] text-faint ${searching ? '' : '[@media(pointer:coarse)]:hidden'}`}
      >
        <span className="flex items-center gap-1 [@media(pointer:coarse)]:hidden">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd> to move
        </span>
        <span className="flex items-center gap-1 [@media(pointer:coarse)]:hidden">
          <Kbd>↵</Kbd> to choose
        </span>
        <span className="flex items-center gap-1 [@media(pointer:coarse)]:hidden">
          <Kbd>Esc</Kbd> {parent ? 'to go back' : 'to close'}
        </span>
        {searching && items.length > 0 && <span className="ml-auto">Searching…</span>}
      </footer>
    </dialog>
  );
}

function Option({
  id,
  index,
  command,
  selected,
  onPoint,
  onChoose,
}: {
  id: string;
  index: number;
  command: Command;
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
      className={`relative flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors duration-100 ${
        selected ? 'bg-surface text-content' : 'text-muted'
      }`}
    >
      {selected && (
        <span
          aria-hidden="true"
          className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-accent"
        />
      )}
      <span className="min-w-0 flex-1 truncate">{command.title}</span>
      {command.hint && <span className="shrink-0 text-xs text-faint">{command.hint}</span>}
      {command.children && (
        <span aria-hidden="true" className="shrink-0 text-faint">
          ›
        </span>
      )}
    </div>
  );
}

/**
 * Open the dialog as a modal once it mounts, and put focus back where it
 * was when it goes: a dialog removed rather than closed would leave focus
 * on the page body.
 */
function useOpenModal(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [ref]);
}

function SearchGlyph() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      className="h-4 w-4 shrink-0 text-faint"
    >
      <circle cx="7" cy="7" r="4.25" />
      <path d="m10.25 10.25 3.25 3.25" />
    </svg>
  );
}

/** The list of commands by group, and what to say when there are none. */
function PaletteList({
  listRef,
  listId,
  sections,
  current,
  optionId,
  onPoint,
  onChoose,
  searching,
  query,
}: {
  listRef: RefObject<HTMLDivElement | null>;
  listId: string;
  sections: ReturnType<typeof arrangeCommands>;
  current: number;
  optionId: (index: number) => string;
  onPoint: (index: number) => void;
  onChoose: (command: Command) => void;
  searching: boolean;
  query: string;
}) {
  let index = -1;
  const none = sections.length === 0;
  return (
    <>
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Commands"
        className="max-h-[min(24rem,58vh)] overflow-y-auto overscroll-contain p-2"
      >
        {sections.map((section) => (
          // biome-ignore lint/a11y/useSemanticElements: options in a listbox are grouped by role="group"; a fieldset groups form controls.
          <div key={section.group} role="group" aria-label={section.group} className="pb-1">
            <p
              aria-hidden="true"
              className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-faint"
            >
              {section.group}
            </p>
            {section.commands.map((command) => {
              index += 1;
              const at = index;
              return (
                <Option
                  key={command.id}
                  id={optionId(at)}
                  index={at}
                  command={command}
                  selected={at === current}
                  onPoint={() => onPoint(at)}
                  onChoose={() => onChoose(command)}
                />
              );
            })}
          </div>
        ))}
      </div>
      {/* Outside the listbox, which holds options and nothing else. */}
      {none ? (
        <p className="px-2.5 pb-8 pt-6 text-center text-sm text-faint">
          {searching ? 'Searching…' : `Nothing matches “${query.trim()}”.`}
        </p>
      ) : null}
    </>
  );
}

/** Sapha answering, or waiting for a yes, in place of the list; the list otherwise. */
function SaphaPane({
  workspaceId,
  answering,
  proposal,
  onBack,
  onClose,
  children,
}: {
  workspaceId: string;
  answering: Question | null;
  proposal: Proposal | null;
  onBack: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  if (proposal) {
    return (
      <SaphaCard workspaceId={workspaceId} intent={proposal} onBack={onBack} onClose={onClose} />
    );
  }
  if (answering) {
    return (
      <SaphaAnswer
        workspaceId={workspaceId}
        question={answering}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }
  return <>{children}</>;
}

/** The palette's list at the top: Sapha's line, what matched on this page, then found elsewhere. */
function arrangePalette(
  sapha: readonly Command[],
  ranked: readonly Command[],
  found: readonly Command[],
  role: Role | undefined,
  query: string,
) {
  // Only a command here that took every word typed: search results match
  // loosely, and a question that finds some issues is still a question.
  return arrangeCommands(
    [...yieldAsk(allowedCommands(sapha, role), ranked.length > 0), ...ranked, ...found],
    { browsing: !query.trim() },
  );
}
