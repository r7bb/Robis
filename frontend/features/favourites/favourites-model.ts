import type { BoardFilter, BoardLayout, FavouriteKind } from '@robis/shared';
import { filterToQuery } from '../../lib/board-filter.ts';
import { documentHref } from '../../lib/links.ts';
import { layoutParams, withParams } from '../board/board-view.ts';

/** What the sidebar needs of a favourite to link to it. */
type Linkable = {
  kind: FavouriteKind;
  targetId: string;
  view: { projectId: string; filter: BoardFilter; layout: BoardLayout } | null;
};

/**
 * Where a favourite opens: a board, a document's page, or a saved view's
 * board with its filter and layout in the address, as picking it does.
 */
export function favouriteHref(workspaceId: string, favourite: Linkable): string {
  if (favourite.kind === 'document') return documentHref(workspaceId, favourite.targetId);
  const projectId = favourite.view?.projectId ?? favourite.targetId;
  const board = `/workspaces/${workspaceId}/projects/${projectId}`;
  if (favourite.kind === 'project' || !favourite.view) return board;
  const query = withParams(
    filterToQuery(favourite.view.filter),
    layoutParams(favourite.view.layout),
  );
  return query ? `${board}?${query}` : board;
}

/**
 * The order with one favourite moved a place up (-1) or down (+1); the
 * same order, as a new list, when it is already at that end or not there.
 */
export function moveFavourite(ids: readonly string[], id: string, step: -1 | 1): string[] {
  const from = ids.indexOf(id);
  const to = from + step;
  if (from === -1 || to < 0 || to >= ids.length) return [...ids];
  return ids.map((each, place) => {
    if (place === from) return ids[to]!;
    if (place === to) return id;
    return each;
  });
}

/** Whether this board, document or view is among the favourites. */
export function isFavourite(
  favourites: readonly { kind: FavouriteKind; targetId: string }[],
  kind: FavouriteKind,
  targetId: string,
): boolean {
  return favourites.some((each) => each.kind === kind && each.targetId === targetId);
}
