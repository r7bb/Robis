'use client';

import type { FavouriteKind } from '@robis/shared';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { isFavourite } from './favourites-model.ts';
import { useFavourites, useToggleFavourite } from './use-favourites.ts';

/**
 * Keep a board, document or saved view as a favourite in the sidebar, or
 * take it out. Yours alone: nobody else sees your favourites.
 */
export function FavouriteToggle({
  workspaceId,
  kind,
  targetId,
}: {
  workspaceId: string;
  kind: FavouriteKind;
  targetId: string;
}) {
  const { t } = useT();
  const favourites = useFavourites(workspaceId);
  const on = isFavourite(favourites.data?.favourites ?? [], kind, targetId);
  const toggle = useToggleFavourite(workspaceId, kind, targetId);
  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        data-favourite-toggle=""
        data-kind={kind}
        disabled={!favourites.isSuccess || toggle.isPending}
        onClick={() => toggle.mutate(!on)}
        title={on ? t('favourites.keptTitle') : t('favourites.keepTitle')}
        className={`shrink-0 rounded px-2 py-1 text-xs transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60 ${
          on ? 'text-accent-soft' : 'text-muted hover:text-content'
        }`}
      >
        {on ? t('favourites.kept') : t('favourites.keep')}
      </button>
      {toggle.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(toggle.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
