/**
 * Home's search, with no React: Home is above every workspace, and search
 * runs inside one, so what is typed finds a workspace by its name, or is
 * searched for inside each, the one last open first.
 */

type Workspace = { id: string; name: string };

export type HomeSearchResult =
  | { kind: 'open'; workspace: Workspace }
  | { kind: 'search'; workspace: Workspace; query: string };

/** At most this many "Search in" rows, so a long list of workspaces stays a short menu. */
const SEARCH_IN_MAX = 6;

/** The workspaces with the one last open first, the rest in their own order. */
function lastFirst(workspaces: readonly Workspace[], lastId: string | null): Workspace[] {
  const last = workspaces.find((workspace) => workspace.id === lastId);
  return last ? [last, ...workspaces.filter((workspace) => workspace !== last)] : [...workspaces];
}

/**
 * What the box offers: nothing typed, every workspace to open; something
 * typed, a search inside each workspace, then the workspaces whose name
 * holds it. Enter takes the first.
 */
export function homeSearchResults(
  typed: string,
  workspaces: readonly Workspace[],
  lastId: string | null,
): HomeSearchResult[] {
  const ordered = lastFirst(workspaces, lastId);
  const query = typed.trim();
  if (!query) return ordered.map((workspace) => ({ kind: 'open', workspace }));
  const lower = query.toLocaleLowerCase();
  const named = ordered.filter((workspace) => workspace.name.toLocaleLowerCase().includes(lower));
  return [
    ...ordered
      .slice(0, SEARCH_IN_MAX)
      .map((workspace) => ({ kind: 'search' as const, workspace, query })),
    ...named.map((workspace) => ({ kind: 'open' as const, workspace })),
  ];
}
