'use client';

import { XIcon } from '@phosphor-icons/react';
import type { SearchFilter } from '@robis/shared';
import { dateFormat } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { CHIP, CHIP_BUTTON } from '../capture/capture-pieces.tsx';
import type { FilterTarget } from './filter-suggest-model.ts';
import type { FilterChoices } from './use-filter-choices.ts';

type T = ReturnType<typeof useT>['t'];

const NAMES: Partial<Record<SearchFilter['kind'], FilterTarget>> = {
  from: 'person',
  assignee: 'person',
  in: 'room',
  on: 'board',
};

/** A day in full, "1 December 2026". */
function dayWords(day: string): string {
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${day}T12:00`),
  );
}

/** The person, room or board a filter names, as it is called; null when it names nothing known. */
function namedAs(filter: SearchFilter, choices: FilterChoices): string | null | undefined {
  const target = NAMES[filter.kind];
  if (!target) return undefined;
  const found = choices[target].find(
    (choice) => choice.value.toLowerCase() === filter.value.toLowerCase(),
  );
  if (found) return found.label;
  // Until the lists come, what was typed stands in.
  return choices.loaded ? null : filter.value;
}

/** Chips that say the same whatever else is typed. */
const FIXED: Record<string, MessageKey> = {
  'from:me': 'searchFilters.fromMe',
  'assignee:me': 'searchFilters.assigneeMe',
  'is:open': 'searchFilters.isOpen',
  'is:done': 'searchFilters.isDone',
  'during:today': 'searchFilters.duringToday',
  'during:week': 'searchFilters.duringWeek',
  'during:month': 'searchFilters.duringMonth',
};

/** What a chip says: "From Ana López", "In #ops", "Open issues", "Before 1 December 2026". */
function chipWords(filter: SearchFilter, name: string | undefined, t: T): string {
  const fixed = FIXED[`${filter.kind}:${filter.value}`];
  if (fixed) return t(fixed);
  const named = name ?? filter.value;
  switch (filter.kind) {
    case 'from':
      return t('searchFilters.from', { name: named });
    case 'assignee':
      return t('searchFilters.assignee', { name: named });
    case 'in':
      return t('searchFilters.in', { room: named });
    case 'on':
      return t('searchFilters.on', { board: named });
    case 'before':
      return t('searchFilters.before', { day: dayWords(filter.value) });
    default:
      // after: the only one left that is not fixed.
      return t('searchFilters.after', { day: dayWords(filter.value) });
  }
}

/**
 * Each filter read from the search box that will narrow the search, as a
 * chip under it; its × takes the filter out of the box. A name that matches
 * no one gets no chip: it is searched as a word. They wrap, so a phone
 * never scrolls sideways.
 */
export function SearchFilterChips({
  filters,
  choices,
  onDrop,
}: {
  filters: readonly SearchFilter[];
  choices: FilterChoices;
  onDrop: (filter: SearchFilter) => void;
}) {
  const { t } = useT();
  const shown = filters.flatMap((filter) => {
    const name = namedAs(filter, choices);
    return name === null ? [] : [{ filter, words: chipWords(filter, name, t) }];
  });
  if (shown.length === 0) return null;
  return (
    <ul aria-label={t('searchFilters.label')} className="flex flex-wrap gap-1.5">
      {shown.map(({ filter, words }) => (
        <li key={`${filter.start}:${filter.raw}`} className={CHIP}>
          <span className="min-w-0 truncate">{words}</span>
          <button
            type="button"
            onClick={() => onDrop(filter)}
            aria-label={t('searchFilters.remove', { filter: words })}
            className={CHIP_BUTTON}
          >
            <XIcon aria-hidden="true" className="h-3 w-3" weight="bold" />
          </button>
        </li>
      ))}
    </ul>
  );
}
