'use client';

import type { BoardFieldLike, FieldValues } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { fieldValueText } from '../issues/field-words.ts';

/**
 * The board fields chosen to show on its cards (at most two), each as its
 * name and value on one quiet line under the title; a field with no value
 * on this issue is left out, and a card with none shows nothing here.
 */
export function CardFields({
  fields,
  values,
  names,
}: {
  /** The board's fields shown on cards, in its order. */
  fields: readonly BoardFieldLike[];
  values: FieldValues | undefined;
  names: ReadonlyMap<string, string>;
}) {
  const { locale } = useT();
  const shown = fields.flatMap((field) => {
    const text = fieldValueText(field, values?.[field.id], names, locale);
    return text ? [{ id: field.id, name: field.name, text }] : [];
  });
  if (shown.length === 0) return null;
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[0.6875rem] leading-4">
      {shown.map((item) => (
        <div key={item.id} className="flex min-w-0 max-w-full items-baseline gap-1">
          <dt className="shrink-0 text-faint">{item.name}</dt>
          <dd className="min-w-0 truncate text-muted">{item.text}</dd>
        </div>
      ))}
    </dl>
  );
}
