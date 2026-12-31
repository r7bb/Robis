'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { limitLine } from './seat-model.ts';

/**
 * The quiet line a term held now or to come shows on a seat with a limit:
 * the day its holder's run in a row reaches the limit, or, in a warning
 * tone, that this term runs past it. Nothing otherwise.
 */
export function SeatLimitLine({
  term,
  limitYears,
  className = '',
}: {
  term: { limitReachedOn: string | null; pastLimit: boolean };
  limitYears: number | null;
  className?: string;
}) {
  const { locale } = useT();
  const line = limitLine(term, limitYears, locale);
  if (!line) return null;
  return (
    <span
      data-seat-limit={line.tone}
      className={`block text-pretty text-xs ${line.tone === 'warning' ? 'font-medium text-amber-300' : 'text-muted'} ${className}`}
    >
      {line.text}
    </span>
  );
}
