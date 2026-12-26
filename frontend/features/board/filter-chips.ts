import type { BoardFilter } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/** A field a board can be filtered by, with the choices it offers. */
export type FilterChoice = {
  field: keyof BoardFilter;
  name: string;
  /** The empty choice: "Any status". */
  any: string;
  options: readonly { value: string; label: string }[];
};

/** One filter in use, read as words: "Status: Done". */
export type FilterChip = { field: keyof BoardFilter; name: string; value: string };

/**
 * The filters in use, in the order the fields are offered, each named and
 * read as its choice's label. A choice no longer offered (a label since
 * deleted, a cycle not loaded yet) still shows, so it can be taken off.
 * Your own name as assignee is left to the Mine button, which says it.
 */
export function filterChips(
  filter: BoardFilter,
  fields: readonly FilterChoice[],
  me?: string | null,
  locale: Locale = 'en',
): FilterChip[] {
  return fields.flatMap(({ field, name, options }) => {
    const chosen = filter[field];
    if (!chosen) return [];
    if (field === 'assigneeId' && me && chosen === me) return [];
    const value =
      options.find((option) => option.value === chosen)?.label ??
      translate(locale, 'board.notListed');
    return [{ field, name, value }];
  });
}
