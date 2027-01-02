'use client';

import { ArrowElbowDownRightIcon, CaretDownIcon, CaretRightIcon } from '@phosphor-icons/react';
import type { KeyboardEvent } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { everyFolded, foldKey, type NestPlace, type NestView } from './table-nest.ts';

/**
 * The table's choice to put each sub-issue under its parent, beside Group
 * by, and the mark a nested row's title carries: an elbow, indented one
 * step for each level, and for a screen reader which issue it belongs to.
 */

export type NestChoice = { nested: boolean; onNested: (next: boolean) => void };

export function NestPick({ nested, onNested, tall = false }: NestChoice & { tall?: boolean }) {
  const { t } = useT();
  return (
    <label
      className={`inline-flex cursor-pointer items-center gap-2 text-muted ${
        tall ? 'h-11 text-sm' : 'h-8 text-xs'
      }`}
    >
      <input
        type="checkbox"
        checked={nested}
        onChange={(event) => onNested(event.target.checked)}
        className="h-4 w-4 accent-accent"
      />
      {t('table.nested')}
    </label>
  );
}

/**
 * A parent's fold: a caret that puts its sub-issues away or brings them
 * back. A row with none keeps the caret's room while any row has one, so
 * the titles stay in line.
 */
export function ParentFold({
  id,
  issueKey,
  nest,
}: {
  id: string;
  issueKey: string;
  nest: NestView;
}) {
  const { t } = useT();
  if (nest.below.size === 0) return null;
  if (!nest.below.has(id)) return <span className="h-6 w-6 shrink-0" aria-hidden="true" />;
  const open = !nest.folded.includes(id);
  const Caret = open ? CaretDownIcon : CaretRightIcon;
  const name = t('table.subIssuesOf', { key: issueKey });
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={name}
      title={name}
      onClick={() => nest.onFold(id)}
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-faint transition-colors duration-[var(--micro)] hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <Caret size={12} weight="bold" aria-hidden="true" />
    </button>
  );
}

/** Folds every parent's sub-issues, or opens them all; only while some row has any. */
export function FoldAll({ nest, tall = false }: { nest: NestView; tall?: boolean }) {
  const { t } = useT();
  if (nest.below.size === 0) return null;
  const all = everyFolded(nest.below, nest.folded);
  return (
    <button
      type="button"
      onClick={nest.onFoldAll}
      className={`inline-flex items-center gap-1.5 rounded px-2 text-muted transition-colors duration-[var(--micro)] hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
        tall ? 'h-11 text-sm' : 'h-8 text-xs'
      }`}
    >
      {all ? (
        <CaretDownIcon size={12} weight="bold" aria-hidden="true" />
      ) : (
        <CaretRightIcon size={12} weight="bold" aria-hidden="true" />
      )}
      {t(all ? 'table.openAll' : 'table.foldAll')}
    </button>
  );
}

/**
 * The arrow keys on a focused row (see foldKey). True when the key was
 * used, so the row's own keys leave it alone; keys from a control inside
 * the row, or with a modifier, are not ours.
 */
export function onNestKey(event: KeyboardEvent<HTMLElement>, id: string, nest: NestView): boolean {
  if (event.target !== event.currentTarget) return false;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
  const move = foldKey(event.key, id, nest);
  if (!move) return false;
  event.preventDefault();
  if (move.kind === 'parent') {
    const selector = `[data-card="${CSS.escape(move.id)}"]`;
    event.currentTarget.ownerDocument.querySelector<HTMLElement>(selector)?.focus();
  } else {
    nest.onFold(move.id);
  }
  return true;
}

/** While a parent's sub-issues are folded away, how many. */
export function FoldedCount({ id, nest }: { id: string; nest: NestView }) {
  const { plural } = useT();
  const under = nest.below.get(id) ?? 0;
  if (under === 0 || !nest.folded.includes(id)) return null;
  return (
    <span className="shrink-0 whitespace-nowrap font-sans text-xs tabular-nums text-faint">
      {plural('table.foldedSubIssues', under)}
    </span>
  );
}

/** Indents, one step a level past the first, so deeper sub-issues sit further in. */
const STEPS = ['', 'pl-4', 'pl-8'] as const;

export function NestMark({ place }: { place: NestPlace | undefined }) {
  const { t } = useT();
  if (!place) return null;
  return (
    <span className={`inline-flex shrink-0 items-center ${STEPS[place.depth - 1] ?? 'pl-8'}`}>
      <ArrowElbowDownRightIcon size={12} aria-hidden="true" className="text-faint" />
      <span className="sr-only">{t('table.subIssueOf', { key: place.parentKey })}</span>
    </span>
  );
}
