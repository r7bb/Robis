'use client';

import { ArrowElbowDownRightIcon } from '@phosphor-icons/react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { NestPlace } from './table-nest.ts';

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
