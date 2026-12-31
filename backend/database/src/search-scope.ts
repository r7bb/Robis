import { type SearchFilter, type SearchFilterKind, searchCreatedRange } from '@robis/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { boardVisibleTo } from './board-access.ts';
import type { Executor } from './index.ts';
import { memberNow } from './queries.ts';
import { channels, projects, users, workspaceMembers } from './schema.ts';

/**
 * What the filters typed in the search box (`search-filters.ts` in the
 * contracts) narrow a search to, once their names are looked up. Each list
 * is "any of these"; a kind of thing a filter does not apply to is left out.
 */
export type SearchScope = {
  /** `from:` who wrote it. */
  authorIds?: readonly string[];
  /** `assignee:` issues assigned to them. */
  assigneeIds?: readonly string[];
  /** `in:` messages in these rooms. */
  channelIds?: readonly string[];
  /** `on:` issues on these boards, and their comments. */
  projectIds?: readonly string[];
  /** `is:` open or done issues. */
  states?: readonly ('open' | 'done')[];
  /** `before:`, `after:` and `during:`: made from (inclusive) until (exclusive). */
  createdFrom?: Date;
  createdUntil?: Date;
};

export type ResolvedSearch = {
  scope: SearchScope;
  /** The filters that narrowed it; any others are searched as words. */
  applied: SearchFilter[];
};

const PERSON_KINDS: ReadonlySet<SearchFilterKind> = new Set(['from', 'assignee']);

/**
 * Look up the names the filters give, only within this workspace: people
 * by username among its members, rooms by name, boards by key among those
 * `viewerId` may read (so a private board's key is a word to anyone not on
 * it, as if there were no such board). `me` is the viewer. A name found
 * nowhere is left out of `applied`, so it is searched as a word.
 */
export async function resolveSearchFilters(
  db: Executor,
  workspaceId: string,
  viewerId: string,
  filters: readonly SearchFilter[],
  { now, timeZone }: { now: Date; timeZone: string },
): Promise<ResolvedSearch> {
  const valuesOf = (match: (filter: SearchFilter) => boolean) => [
    ...new Set(filters.filter(match).map((filter) => filter.value)),
  ];
  const usernames = valuesOf((f) => PERSON_KINDS.has(f.kind) && f.value !== 'me');
  const roomNames = valuesOf((f) => f.kind === 'in');
  const boardKeys = valuesOf((f) => f.kind === 'on');

  const [people, rooms, boards] = await Promise.all([
    usernames.length === 0
      ? []
      : db
          .select({ id: users.id, name: users.username })
          .from(users)
          .innerJoin(
            workspaceMembers,
            and(
              eq(workspaceMembers.userId, users.id),
              eq(workspaceMembers.workspaceId, workspaceId),
              memberNow(),
            ),
          )
          .where(inArray(users.username, usernames)),
    roomNames.length === 0
      ? []
      : db
          .select({ id: channels.id, name: channels.name })
          .from(channels)
          .where(and(eq(channels.workspaceId, workspaceId), inArray(channels.name, roomNames))),
    boardKeys.length === 0
      ? []
      : db
          .select({ id: projects.id, name: projects.key })
          .from(projects)
          .where(
            and(
              eq(projects.workspaceId, workspaceId),
              inArray(projects.key, boardKeys),
              boardVisibleTo(viewerId, projects.id),
            ),
          ),
  ]);
  const personId = new Map<string, string>([
    ...people.map((row): [string, string] => [row.name, row.id]),
    ['me', viewerId],
  ]);
  const roomId = new Map(rooms.map((row) => [row.name, row.id]));
  const boardId = new Map(boards.map((row) => [row.name, row.id]));

  // Which names each filter looks up; the rest (is:, the dates) need none.
  const lookups: Partial<Record<SearchFilterKind, Map<string, string>>> = {
    from: personId,
    assignee: personId,
    in: roomId,
    on: boardId,
  };
  const applied: SearchFilter[] = [];
  const ids: Partial<Record<SearchFilterKind, string[]>> = {};
  for (const filter of filters) {
    const lookup = lookups[filter.kind];
    const id = lookup ? lookup.get(filter.value) : filter.value;
    if (id === undefined) continue;
    ids[filter.kind] = [...(ids[filter.kind] ?? []), id];
    applied.push(filter);
  }

  const range = searchCreatedRange(applied, now, timeZone);
  const some = <T extends string>(list: T[] | undefined) => (list ? [...new Set(list)] : undefined);
  const scope: SearchScope = {
    authorIds: some(ids.from),
    assigneeIds: some(ids.assignee),
    channelIds: some(ids.in),
    projectIds: some(ids.on),
    states: some(ids.is as ('open' | 'done')[] | undefined),
    createdFrom: range.from ?? undefined,
    createdUntil: range.until ?? undefined,
  };
  return { scope, applied };
}

/** Whether a scope narrows anything at all. */
export function scopeNarrows(scope: SearchScope): boolean {
  return Object.values(scope).some((value) => value !== undefined);
}
