import { type GraphLink, isClosed } from '@robis/shared';
import {
  addTo,
  cleanLinks,
  type GraphLayout,
  linkKey,
  loopLinks,
  type PlacedNode,
} from './graph-layout.ts';

/**
 * What the graph works out about its issues beyond where they sit: what an
 * issue waits on and holds up however far round (for focus), the longest
 * chain of work still to do, which issues are blocked, and where the arrow
 * keys go. Pure, and safe with loops: every walk visits an issue once.
 */

type Way = 'up' | 'down';

/** Each issue with the issues one link away, one way round. */
function neighbours(links: readonly GraphLink[], way: Way): Map<string, string[]> {
  const near = new Map<string, string[]>();
  for (const link of links) {
    const [from, to] =
      way === 'up' ? [link.blockedId, link.blockerId] : [link.blockerId, link.blockedId];
    addTo(near, from, to);
  }
  return near;
}

/**
 * Everything an issue waits on (`up`) or holds up (`down`), however far
 * round; never the issue itself, even round a loop.
 */
export function reachable(links: readonly GraphLink[], start: string, way: Way): Set<string> {
  const near = neighbours(links, way);
  const seen = new Set<string>([start]);
  const queue = [start];
  for (let at = 0; at < queue.length; at++) {
    for (const next of near.get(queue[at] as string) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  seen.delete(start);
  return seen;
}

/** An issue with everything upstream and downstream of it: what focus leaves lit. */
export function chainAround(links: readonly GraphLink[], id: string): Set<string> {
  return new Set([id, ...reachable(links, id, 'up'), ...reachable(links, id, 'down')]);
}

type Issue = { id: string; status: string };

/** The unfinished issues that wait on an unfinished issue among those given. */
export function blockedIds(issues: readonly Issue[], links: readonly GraphLink[]): Set<string> {
  const open = new Set(issues.filter((issue) => !isClosed(issue.status)).map((issue) => issue.id));
  return new Set(
    links
      .filter((link) => open.has(link.blockerId) && open.has(link.blockedId))
      .map((link) => link.blockedId),
  );
}

/**
 * The longest chain of unfinished work: the most unfinished issues in a row,
 * each waiting on the one before. Ties go to the chain that ends, then
 * runs, through issues earlier in the order given. Links closing a loop are
 * left out, so it always ends. Empty when no two unfinished issues are linked.
 */
export function longestOpenChain(
  issues: readonly Issue[],
  links: readonly GraphLink[],
): { ids: string[]; links: Set<string> } {
  const openIds = issues.filter((issue) => !isClosed(issue.status)).map((issue) => issue.id);
  const open = cleanLinks(openIds, links);
  const loops = loopLinks(openIds, open);
  const dag = open.filter((link) => !loops.has(linkKey(link)));
  const { length, previous } = chainsEndingAt(openIds, dag);
  // The first issue in the order with the longest chain ending at it.
  const end = openIds.reduce<string | undefined>(
    (best, id) =>
      best === undefined || (length.get(id) ?? 1) > (length.get(best) ?? 1) ? id : best,
    undefined,
  );
  if (end === undefined || (length.get(end) ?? 1) < 2) return { ids: [], links: new Set() };
  const ids = [end];
  for (let at = previous.get(end); at !== undefined; at = previous.get(at)) ids.unshift(at);
  const chainLinks = new Set(
    ids.slice(1).map((id, index) => linkKey({ blockerId: ids[index] as string, blockedId: id })),
  );
  return { ids, links: chainLinks };
}

/**
 * The longest chain ending at each issue, and the issue before it on that
 * chain (the earliest in the order, on a tie), worked out so that what is
 * waited on always comes first.
 */
function chainsEndingAt(ids: readonly string[], dag: readonly GraphLink[]) {
  const order = new Map(ids.map((id, index) => [id, index]));
  const before = neighbours(dag, 'up');
  const length = new Map<string, number>();
  const previous = new Map<string, string>();
  for (const id of topological(ids, dag)) {
    const from = (before.get(id) ?? []).reduce<string | undefined>((best, blocker) => {
      if (best === undefined) return blocker;
      const longer = (length.get(blocker) ?? 1) - (length.get(best) ?? 1);
      const earlier = (order.get(blocker) ?? 0) < (order.get(best) ?? 0);
      return longer > 0 || (longer === 0 && earlier) ? blocker : best;
    }, undefined);
    length.set(id, from === undefined ? 1 : (length.get(from) ?? 1) + 1);
    if (from !== undefined) previous.set(id, from);
  }
  return { length, previous };
}

/** Issues so that each comes after everything it waits on; ties in the order given. */
function topological(ids: readonly string[], dag: readonly GraphLink[]): string[] {
  const into = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const link of dag) into.set(link.blockedId, (into.get(link.blockedId) ?? 0) + 1);
  const after = neighbours(dag, 'down');
  const queue = ids.filter((id) => into.get(id) === 0);
  for (let at = 0; at < queue.length; at++) {
    for (const next of after.get(queue[at] as string) ?? []) {
      const left = (into.get(next) ?? 0) - 1;
      into.set(next, left);
      if (left === 0) queue.push(next);
    }
  }
  return queue;
}

export type Step = 'left' | 'right' | 'up' | 'down';

/** The arrow keys' names for each step. */
export const STEP_KEYS: Record<string, Step> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/**
 * Where an arrow key goes from an issue: right to an issue it holds up,
 * left to one it waits on (the nearest in height to it, then the higher),
 * up and down to the issue above or below it in its column. Null when
 * there is nowhere that way.
 */
export function stepFrom(layout: GraphLayout, from: string, step: Step): string | null {
  const byId = new Map(layout.nodes.map((node) => [node.id, node]));
  const here = byId.get(from);
  if (!here) return null;
  if (step === 'up' || step === 'down') {
    const row = here.row + (step === 'up' ? -1 : 1);
    return layout.nodes.find((node) => node.layer === here.layer && node.row === row)?.id ?? null;
  }
  const way = step === 'right' ? 'down' : 'up';
  const options = (neighbours(layout.links, way).get(from) ?? [])
    .map((id) => byId.get(id))
    .filter((node): node is PlacedNode => node !== undefined);
  const nearest = options.sort(
    (a, b) => Math.abs(a.y - here.y) - Math.abs(b.y - here.y) || a.y - b.y || a.layer - b.layer,
  )[0];
  return nearest?.id ?? null;
}
