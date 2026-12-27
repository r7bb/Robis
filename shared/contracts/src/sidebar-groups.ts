/**
 * The workspace sidebar's folding groups, below its main pages and
 * Favourites, Boards and Docs: Plan and Know. Each person chooses which
 * are open and which are hidden, kept with the account like the home's
 * arrangement, so the rail looks the same on every device. New accounts
 * see every group, folded, so the rail starts short. Talk was a group
 * once; its pages are now the rail's main pages, never folded, and a
 * stored state still naming it reads as if it did not.
 */

export const SIDEBAR_GROUPS = ['plan', 'know'] as const;

export type SidebarGroup = (typeof SIDEBAR_GROUPS)[number];

/** One person's groups: which are open and which are hidden. Neither by default. */
export type SidebarGroupsState = {
  open: readonly SidebarGroup[];
  hidden: readonly SidebarGroup[];
};

export const DEFAULT_SIDEBAR_GROUPS: SidebarGroupsState = { open: [], hidden: [] };

const KNOWN: ReadonlySet<string> = new Set(SIDEBAR_GROUPS);

export function isSidebarGroup(id: unknown): id is SidebarGroup {
  return typeof id === 'string' && KNOWN.has(id);
}

/** Known groups only, each once, in the rail's order. */
function groupsIn(raw: unknown): SidebarGroup[] {
  if (!Array.isArray(raw)) return [];
  const listed = new Set(raw.filter(isSidebarGroup));
  return SIDEBAR_GROUPS.filter((group) => listed.has(group));
}

/**
 * A stored state as far as it can be trusted: anything that is not an
 * object is the default, and a group since removed is dropped.
 */
export function readSidebarGroups(raw: unknown): SidebarGroupsState {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return DEFAULT_SIDEBAR_GROUPS;
  const { open, hidden } = raw as { open?: unknown; hidden?: unknown };
  return { open: groupsIn(open), hidden: groupsIn(hidden) };
}

/** The same state with one group opened or folded. */
export function foldSidebarGroup(
  state: SidebarGroupsState,
  group: SidebarGroup,
  open: boolean,
): SidebarGroupsState {
  const others = state.open.filter((g) => g !== group);
  return { ...state, open: groupsIn(open ? [...others, group] : others) };
}

/** The same state with one group shown or hidden. */
export function hideSidebarGroup(
  state: SidebarGroupsState,
  group: SidebarGroup,
  hidden: boolean,
): SidebarGroupsState {
  const others = state.hidden.filter((g) => g !== group);
  return { ...state, hidden: groupsIn(hidden ? [...others, group] : others) };
}

/** Whether a state is the default one, so it can be saved as none at all. */
export function isDefaultSidebarGroups(state: SidebarGroupsState): boolean {
  return state.open.length === 0 && state.hidden.length === 0;
}
