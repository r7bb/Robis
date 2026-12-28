'use client';

import { PlusIcon } from '@phosphor-icons/react';
import type { IssueStatus } from '@robis/shared';
import {
  type FocusEvent,
  type FormEvent,
  Fragment,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import {
  type GapCard,
  gapFieldKey,
  gapIssueInput,
  gapLabel,
  gapOf,
  gapPlace,
  gapShown,
} from './gap-add.ts';

/**
 * A column's cards, with a way to add an issue in any gap between them
 * (gap-add.ts): pointed at, a gap shows a thin line and a small + button;
 * pressed, a title field opens right there, and the issue is filed in that
 * place, through the offline queue like the board's other add.
 *
 * The cards are drawn by the board and handed in already made, so the
 * pointer and focus coming and going here redraw this list alone.
 */

type NewIssue = NonNullable<ReturnType<typeof gapIssueInput>>;

/**
 * Zero high, so the cards keep their spacing; the first card, below the
 * first gap, keeps its place at the top too.
 */
const GAP = 'relative !mt-0 h-0';
const LIST = 'mt-2 min-h-12 flex-1 space-y-1.5 [&>[data-gap-line]:first-child+li]:!mt-0';

/**
 * The line either side of the button. It fades in and grows out from the
 * button where motion is welcome; with reduced motion it is simply there.
 */
const LINE =
  'h-px flex-1 bg-accent-soft opacity-0 group-hover/gap:opacity-100 group-focus-within/gap:opacity-100 motion-safe:scale-x-50 motion-safe:transition-[opacity,transform] motion-safe:duration-[var(--micro)] motion-safe:ease-[var(--ease)] motion-safe:group-hover/gap:scale-x-100 motion-safe:group-focus-within/gap:scale-x-100';

/** The + itself: unseen until its gap is pointed at or it has focus; a 28px place to press. */
const PLUS =
  "relative flex size-5 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-content opacity-0 shadow-card outline-none after:absolute after:-inset-1 after:content-[''] hover:border-accent hover:bg-accent hover:text-accent-contrast focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent-soft group-hover/gap:opacity-100 motion-safe:transition-[opacity,background-color,color] motion-safe:duration-[var(--micro)]";

export function GapList({
  status,
  cards,
  items,
  end,
  offered,
  onAdd,
}: {
  status: IssueStatus;
  /** The column's cards as shown, top to bottom. */
  cards: readonly GapCard[];
  /** What the board draws for each card, in the same order, each with its key. */
  items: readonly ReactNode[];
  /** After the last card (where a carried card can be let go below it). */
  end: ReactNode;
  /** Whether the board offers adding in a gap now (offersGapAdd). */
  offered: boolean;
  /** Files the issue; resolves with it once it is on the board here. */
  onAdd: (input: NewIssue) => Promise<{ id: string }>;
}) {
  const list = useRef<HTMLUListElement>(null);
  const { t, locale } = useT();
  const [hovered, setHovered] = useState(false);
  // The card holding focus, or whose control does; kept by id, as cards come and go.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  // The open field, kept by the card below it (null: below the last).
  const [open, setOpen] = useState<{ before: string | null } | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const filing = useRef(false);

  const ids = cards.map((card) => card.id);
  const focusedAt = focusedId === null ? -1 : ids.indexOf(focusedId);
  const focused = focusedAt === -1 ? null : focusedAt;
  const openGap = open && offered ? gapOf(ids, open.before) : null;
  const columnName = statusLabel(status, locale);

  function close() {
    setOpen(null);
    setDraft('');
    setError(null);
  }

  /** Back to the + a field was opened from, or to a card beside it. */
  function returnFocus(gap: number) {
    const beside = ids[gap - 1] ?? ids[gap] ?? null;
    setFocusedId(beside);
    requestAnimationFrame(() => {
      const button = list.current?.querySelector<HTMLElement>(
        `[data-gap="${CSS.escape(ids[gap] ?? 'end')}"] button`,
      );
      const card = beside ? list.current?.querySelector<HTMLElement>(cardSelector(beside)) : null;
      (button ?? card)?.focus();
    });
  }

  async function file(event: FormEvent) {
    event.preventDefault();
    if (openGap === null || filing.current) return;
    const input = gapIssueInput(draft, status, cards, openGap);
    if (!input) return;
    filing.current = true;
    try {
      const issue = await onAdd(input);
      close();
      focusCardSoon(list.current, issue.id);
    } catch {
      setError(t('gap.failed'));
    } finally {
      filing.current = false;
    }
  }

  function noteFocus(event: FocusEvent<HTMLUListElement>) {
    const target = event.target as HTMLElement;
    // Into a gap's own button or field: the card beside it is still the one.
    if (target.closest('[data-gap]')) return;
    setFocusedId(target.closest<HTMLElement>('[data-card]')?.dataset.card ?? null);
  }

  function noteBlur(event: FocusEvent<HTMLUListElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setFocusedId(null);
    // Left with nothing typed, the field goes; with words in it, it waits.
    if (!draft.trim()) close();
  }

  const notePointer = (over: boolean) => (event: PointerEvent) => {
    if (event.pointerType !== 'touch') setHovered(over);
  };

  function gap(at: number): ReactNode {
    if (!offered) return null;
    const before = ids[at] ?? 'end';
    if (openGap === at) {
      return (
        <li key={`gap-${before}`} data-gap={before}>
          <GapField
            where={gapPlace(cards, at, columnName, locale)}
            value={draft}
            onChange={setDraft}
            onFile={file}
            onCancel={() => {
              close();
              returnFocus(at);
            }}
            error={error}
          />
        </li>
      );
    }
    if (!gapShown(at, { hovered, focused, open: openGap })) return null;
    // A Tab stop only beside the focused card: shown for the pointer alone, it is not one.
    const byKeys = gapShown(at, { hovered: false, focused, open: null });
    return (
      <li key={`gap-${before}`} data-gap={before} data-gap-line className={GAP}>
        <div
          className={`group/gap absolute inset-x-0 z-10 flex h-3 -translate-y-1/2 items-center ${
            at === 0 ? '-top-1' : 'top-[3px]'
          }`}
        >
          <span aria-hidden="true" className={`${LINE} origin-right`} />
          <button
            type="button"
            aria-label={gapLabel(cards, at, columnName, locale)}
            title={gapLabel(cards, at, columnName, locale)}
            tabIndex={byKeys ? 0 : -1}
            onClick={() => {
              setError(null);
              setDraft('');
              setOpen({ before: ids[at] ?? null });
            }}
            className={PLUS}
          >
            <PlusIcon size={11} weight="bold" aria-hidden="true" />
          </button>
          <span aria-hidden="true" className={`${LINE} origin-left`} />
        </div>
      </li>
    );
  }

  return (
    <ul
      ref={list}
      className={LIST}
      onFocus={noteFocus}
      onBlur={noteBlur}
      onPointerEnter={notePointer(true)}
      onPointerLeave={notePointer(false)}
    >
      {cards.map((card, index) => (
        <Fragment key={card.id}>
          {gap(index)}
          {items[index]}
        </Fragment>
      ))}
      {gap(cards.length)}
      {end}
    </ul>
  );
}

const cardSelector = (id: string) => `[data-card="${CSS.escape(id)}"]`;

/** The card just added, focused once it is drawn: this frame, or the next. */
function focusCardSoon(list: HTMLElement | null, id: string, tries = 2) {
  requestAnimationFrame(() => {
    const card = list?.querySelector<HTMLElement>(cardSelector(id));
    if (card) card.focus();
    else if (tries > 1) focusCardSoon(list, id, tries - 1);
  });
}

/** The title field in a gap: Enter files it there, Escape or Shift-Enter put it away. */
function GapField({
  where,
  value,
  onChange,
  onFile,
  onCancel,
  error,
}: {
  /** Where it is, in words: "between GTM-3 and GTM-7". */
  where: string;
  value: string;
  onChange: (value: string) => void;
  onFile: (event: FormEvent) => void;
  onCancel: () => void;
  error: string | null;
}) {
  const id = useId();
  const { t } = useT();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => field.current?.focus(), []);
  return (
    <form onSubmit={onFile}>
      <label htmlFor={`${id}-title`} className="sr-only">
        {t('gap.newIssue', { place: where })}
      </label>
      <input
        ref={field}
        id={`${id}-title`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          const said = gapFieldKey({
            key: event.key,
            shiftKey: event.shiftKey,
            isComposing: event.nativeEvent.isComposing,
          });
          if (said !== 'cancel') return;
          // Not the board's Escape too, nor the form's submit on Shift-Enter.
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }}
        aria-describedby={`${id}-hint`}
        aria-invalid={error ? true : undefined}
        placeholder={t('board.newIssuePlaceholder')}
        className="h-9 w-full min-w-0 rounded-lg border border-accent bg-raised px-2.5 text-[0.8125rem] text-content shadow-card outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent/60"
      />
      <p id={`${id}-hint`} className="mt-1 px-0.5 text-[0.6875rem] leading-4 text-faint">
        {t('gap.hint')}
      </p>
      {error ? (
        <p role="alert" className="mt-1 px-0.5 text-[0.6875rem] leading-4 text-danger-soft">
          {error}
        </p>
      ) : null}
    </form>
  );
}
