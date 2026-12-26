import { isClosed } from './domain.ts';

/**
 * A board's issues as a graph: each issue that waits on another, or holds
 * one up, with a link (an arrow) from what is waited on to what waits. The
 * sum behind the cap is kept apart from the API so it is tested on its own.
 */

/** The most issues one board's graph is sent: past this the page says so. */
export const ISSUE_GRAPH_NODES_MAX = 300;

/** The most links read for one board's graph: far past any real board. */
export const ISSUE_GRAPH_LINKS_MAX = 2000;

/** One link: `blockedId` waits on `blockerId`. */
export type GraphLink = { blockerId: string; blockedId: string };

/** What the cap needs of an issue: its status, and whether it is on the board asked for. */
type Cappable = { id: string; status: string; onBoard: boolean };

/** Which issues go first when not every one fits: the board's own open work, then other open work. */
function rank(node: Cappable): number {
  const open = !isClosed(node.status);
  if (open && node.onBoard) return 0;
  if (open) return 1;
  if (node.onBoard) return 2;
  return 3;
}

/**
 * At most `max` issues, and only the links between those kept. When there
 * are too many, the board's own unfinished issues are kept first, then
 * unfinished ones on other boards, then the finished: what is still to do
 * is what the graph is for. Within each, the order given is kept, so the
 * same board gives the same graph. `total` is how many there were.
 */
export function capGraph<N extends Cappable>(
  nodes: readonly N[],
  links: readonly GraphLink[],
  max: number,
): { nodes: N[]; links: GraphLink[]; total: number; capped: boolean } {
  if (nodes.length <= max) {
    const known = new Set(nodes.map((node) => node.id));
    return {
      nodes: [...nodes],
      links: links.filter((link) => known.has(link.blockerId) && known.has(link.blockedId)),
      total: nodes.length,
      capped: false,
    };
  }
  const kept = new Set(
    nodes
      .map((node, index) => ({ node, index, rank: rank(node) }))
      .sort((a, b) => a.rank - b.rank || a.index - b.index)
      .slice(0, Math.max(0, max))
      .map((entry) => entry.node.id),
  );
  return {
    nodes: nodes.filter((node) => kept.has(node.id)),
    links: links.filter((link) => kept.has(link.blockerId) && kept.has(link.blockedId)),
    total: nodes.length,
    capped: true,
  };
}
