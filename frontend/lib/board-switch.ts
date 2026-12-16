/**
 * The boards the phone's Boards tab offers when held: a quick way to move
 * between boards, as the tab itself opens the one you were last on.
 */

/** The most boards the menu lists; the one showing always among them. */
export const BOARDS_SHOWN = 10;

type Board = { id: string; name: string; archived: boolean };
export type BoardChoice = { id: string; name: string; current: boolean };

/** The open boards, in their order, cut to the most shown, with the one showing marked and kept. */
export function boardsToSwitch(boards: readonly Board[], currentId: string | null): BoardChoice[] {
  const open = boards
    .filter((board) => !board.archived)
    .map(({ id, name }) => ({ id, name, current: id === currentId }));
  if (open.length <= BOARDS_SHOWN) return open;
  const kept = open.slice(0, BOARDS_SHOWN);
  const current = open.find((board) => board.current);
  if (!current || kept.includes(current)) return kept;
  return [...kept.slice(0, BOARDS_SHOWN - 1), current];
}

/** The board a page in this workspace shows, from its address, or null. */
export function boardAt(pathname: string, workspaceId: string): string | null {
  const prefix = `/workspaces/${workspaceId}/projects/`;
  if (!pathname.startsWith(prefix)) return null;
  return pathname.slice(prefix.length).split('/')[0] || null;
}
