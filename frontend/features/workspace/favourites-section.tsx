'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { favouriteHref, moveFavourite } from '../favourites/favourites-model.ts';
import { useFavourites, useReorderFavourites } from '../favourites/use-favourites.ts';

const ROW =
  'flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const MOVE =
  'rounded px-1 text-xs text-faint transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:invisible';

/** A word before each name, saying what it is. */
const KIND_LABEL = {
  project: 'favourites.board',
  document: 'favourites.doc',
  view: 'favourites.view',
} as const;

/**
 * The boards, documents and saved views you keep as favourites here, in
 * your order, in the sidebar: one click to each, and a place up or down.
 * Drawn only once there is one, so the rail stays quiet until then.
 */
export function FavouritesSection({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const pathname = usePathname();
  const favourites = useFavourites(workspaceId);
  const reorder = useReorderFavourites(workspaceId);
  const rows = favourites.data?.favourites ?? [];
  if (rows.length === 0) return null;
  const ids = rows.map((row) => row.id);
  const move = (id: string, step: -1 | 1) => reorder.mutate(moveFavourite(ids, id, step));
  return (
    <section className="space-y-1.5" aria-labelledby="favourites-heading">
      <h2 id="favourites-heading" className="px-2 text-[0.6875rem] font-medium text-faint">
        {t('sidebar.favourites')}
      </h2>
      <ul className="space-y-px">
        {rows.map((row, place) => {
          const href = favouriteHref(workspaceId, row);
          const here = pathname === href.split('?')[0] && row.kind !== 'view';
          return (
            <li key={row.id} className="group flex items-center gap-0.5">
              <Link
                href={href}
                aria-current={here ? 'page' : undefined}
                className={`${ROW} ${here ? 'bg-raised text-content' : 'text-muted hover:bg-raised hover:text-content'}`}
              >
                <span className="shrink-0 text-[0.6875rem] text-faint">
                  {t(KIND_LABEL[row.kind])}
                </span>
                <span className="min-w-0 flex-1 truncate">{row.name}</span>
              </Link>
              <span className="flex shrink-0 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100">
                <button
                  type="button"
                  className={MOVE}
                  disabled={place === 0 || reorder.isPending}
                  onClick={() => move(row.id, -1)}
                  aria-label={t('favourites.moveUp', { name: row.name })}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={MOVE}
                  disabled={place === rows.length - 1 || reorder.isPending}
                  onClick={() => move(row.id, 1)}
                  aria-label={t('favourites.moveDown', { name: row.name })}
                >
                  ↓
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {reorder.isError ? (
        <p role="alert" className="px-2 text-xs text-danger-soft">
          {(reorder.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}
