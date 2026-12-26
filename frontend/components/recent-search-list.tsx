'use client';

import { useT } from '../lib/i18n/locale-context.tsx';

/**
 * Your recent searches on the Search page, before anything is typed: on a
 * phone, where the top bar's box (which offers them too) is not shown,
 * the one way back to a search made before. One press runs it again.
 */
export function RecentSearchList({
  recent,
  onPick,
  onClear,
}: {
  recent: readonly string[];
  onPick: (query: string) => void;
  onClear: () => void;
}) {
  const { t } = useT();
  if (recent.length === 0) return null;
  return (
    <section aria-labelledby="recent-searches" className="mt-6">
      <div className="flex items-center justify-between">
        <h2 id="recent-searches" className="text-xs font-medium text-faint">
          {t('hold.recent')}
        </h2>
        <button
          type="button"
          onClick={onClear}
          className="-mr-1 min-h-11 rounded px-1 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:min-h-0"
        >
          {t('search.clear')}
        </button>
      </div>
      <ul className="mt-1 divide-y divide-line rounded-lg border border-line bg-raised">
        {recent.map((again) => (
          <li key={again}>
            <button
              type="button"
              onClick={() => onPick(again)}
              className="block min-h-11 w-full truncate px-4 py-2.5 text-left text-sm text-muted transition-colors hover:bg-surface hover:text-content focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft"
            >
              {again}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
