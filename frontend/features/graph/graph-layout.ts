import type { GraphLink } from '@robis/shared';

/**
 * Lays a graph of who waits on whom out from left to right: what is waited
 * on to the left, what waits to the right. Layered the usual way (Sugiyama):
 * loops broken, each issue put in the column one past the furthest issue it
 * waits on (the longest path), links that skip columns given a waypoint in
 * each column they cross, then each column reordered a few times by the
 * average place of its neighbours (barycentres) to cross fewer lines, the
 * order with the fewest crossings kept. Pure and deterministic: the same
 * issues and links in the same order always give the same picture.
 */

/** A card's size on the graph, and the room between columns and rows. */
export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 52;
const COLUMN_GAP = 88;
const ROW_GAP = 18;
/** The room a waypoint takes in its column: a line passing through, not a card. */
const WAYPOINT_ROOM = 14;
/** The margin around the whole picture. */
const PADDING = 24;
/** Reordering passes, alternating left to right and right to left. */
const SWEEPS = 12;

export type Point = { x: number; y: number };

export type PlacedNode = {
  id: string;
  /** Its column, from 0 at the left. */
  layer: number;
  /** Its place in the column among the issues (waypoints left out), from 0 at the top. */
  row: number;
  /** Its top left corner. */
  x: number;
  y: number;
};

type RoutedLink = GraphLink & {
  /** From the blocker's edge to the waiting issue's edge, through any waypoints. */
  points: Point[];
  /** Part of a loop, drawn backwards: the API refuses these, so only old data has them. */
  loop: boolean;
};

export type GraphLayout = {
  /** In reading order: column by column, top to bottom. */
  nodes: PlacedNode[];
  links: RoutedLink[];
  width: number;
  height: number;
};

/** A link's own name, for sets and keys. */
export const linkKey = (link: GraphLink) => `${link.blockerId}>${link.blockedId}`;

/** The links worth drawing: both ends known, never an issue to itself, each once. */
export function cleanLinks(ids: readonly string[], links: readonly GraphLink[]): GraphLink[] {
  const known = new Set(ids);
  const seen = new Set<string>();
  return links.filter((link) => {
    const key = linkKey(link);
    if (link.blockerId === link.blockedId || seen.has(key)) return false;
    if (!known.has(link.blockerId) || !known.has(link.blockedId)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The links that close a loop, found walking depth first from each issue in
 * the order given: a link back to an issue still being walked. Turning
 * those round leaves no loop, so the columns always have an order.
 */
export function loopLinks(ids: readonly string[], links: readonly GraphLink[]): Set<string> {
  const out = new Map<string, string[]>();
  for (const link of links) addTo(out, link.blockerId, link.blockedId);
  const state = new Map<string, 'walking' | 'done'>();
  const back = new Set<string>();
  for (const start of ids) {
    if (!state.has(start)) walkFrom(start, out, state, back);
  }
  return back;
}

/**
 * One depth-first walk, without recursion so a long chain cannot overflow
 * the stack: each link back to an issue still being walked goes in `back`.
 */
function walkFrom(
  start: string,
  out: ReadonlyMap<string, readonly string[]>,
  state: Map<string, 'walking' | 'done'>,
  back: Set<string>,
) {
  const stack: { id: string; next: number }[] = [{ id: start, next: 0 }];
  state.set(start, 'walking');
  while (stack.length > 0) {
    const top = stack[stack.length - 1] as { id: string; next: number };
    const to = (out.get(top.id) ?? [])[top.next];
    if (to === undefined) {
      state.set(top.id, 'done');
      stack.pop();
      continue;
    }
    top.next += 1;
    const seen = state.get(to);
    if (seen === 'walking') back.add(linkKey({ blockerId: top.id, blockedId: to }));
    if (seen !== undefined) continue;
    state.set(to, 'walking');
    stack.push({ id: to, next: 0 });
  }
}

/** A value added to the list kept under a key, the list made when there is none. */
export function addTo<K, V>(map: Map<K, V[]>, key: K, value: V) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Each issue's column: 0 when it waits on nothing, else one past the furthest it waits on. */
function layersOf(ids: readonly string[], edges: readonly [string, string][]): Map<string, number> {
  const into = new Map<string, number>(ids.map((id) => [id, 0]));
  const out = new Map<string, string[]>();
  for (const [from, to] of edges) {
    into.set(to, (into.get(to) ?? 0) + 1);
    addTo(out, from, to);
  }
  const layer = new Map<string, number>(ids.map((id) => [id, 0]));
  const queue = ids.filter((id) => into.get(id) === 0);
  for (let at = 0; at < queue.length; at++) {
    const id = queue[at] as string;
    for (const to of out.get(id) ?? []) {
      layer.set(to, Math.max(layer.get(to) ?? 0, (layer.get(id) ?? 0) + 1));
      const left = (into.get(to) ?? 0) - 1;
      into.set(to, left);
      if (left === 0) queue.push(to);
    }
  }
  return layer;
}

/** A column's entries: issues by id, waypoints by a name no issue can have. */
type Columns = string[][];
const isWaypoint = (id: string) => id.startsWith('~');

/** How many times the lines between two neighbouring columns cross: inversions, counted by merge sort. */
function crossingsBetween(segments: readonly [number, number][]): number {
  const lower = [...segments].sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((s) => s[1]);
  let count = 0;
  const sort = (list: number[]): number[] => {
    if (list.length < 2) return list;
    const middle = list.length >> 1;
    const left = sort(list.slice(0, middle));
    const right = sort(list.slice(middle));
    const merged: number[] = [];
    let i = 0;
    let j = 0;
    while (i < left.length && j < right.length) {
      if ((left[i] as number) <= (right[j] as number)) merged.push(left[i++] as number);
      else {
        count += left.length - i;
        merged.push(right[j++] as number);
      }
    }
    return [...merged, ...left.slice(i), ...right.slice(j)];
  };
  sort(lower);
  return count;
}

/** Every crossing in the picture, column pair by column pair. */
export function countCrossings(columns: Columns, segments: readonly [string, string][]): number {
  const place = new Map<string, number>();
  const column = new Map<string, number>();
  for (const [layer, entries] of columns.entries()) {
    for (const [index, id] of entries.entries()) {
      place.set(id, index);
      column.set(id, layer);
    }
  }
  const byLayer = new Map<number, [number, number][]>();
  for (const [from, to] of segments) {
    addTo(byLayer, column.get(from) ?? 0, [place.get(from) ?? 0, place.get(to) ?? 0]);
  }
  let total = 0;
  for (const pairs of byLayer.values()) total += crossingsBetween(pairs);
  return total;
}

/** A column reordered by the average place of each entry's neighbours in the column beside it. */
function reorder(
  entries: readonly string[],
  neighbours: Map<string, string[]>,
  beside: Map<string, number>,
) {
  return entries
    .map((id, index) => {
      const near = (neighbours.get(id) ?? []).map((other) => beside.get(other) ?? 0);
      const weight = near.length > 0 ? near.reduce((sum, at) => sum + at, 0) / near.length : index;
      return { id, index, weight };
    })
    .sort((a, b) => a.weight - b.weight || a.index - b.index)
    .map((entry) => entry.id);
}

/** Places of every entry in one column. */
const placesIn = (entries: readonly string[]) => new Map(entries.map((id, index) => [id, index]));

/** The columns reordered to cross fewer lines; the best order seen is kept. */
function untangle(columns: Columns, segments: readonly [string, string][]): Columns {
  const before = new Map<string, string[]>();
  const after = new Map<string, string[]>();
  for (const [from, to] of segments) {
    addTo(after, from, to);
    addTo(before, to, from);
  }
  let current = columns.map((entries) => [...entries]);
  let best = current;
  let fewest = countCrossings(current, segments);
  for (let pass = 0; pass < SWEEPS && fewest > 0; pass++) {
    // Left to right, each column by what it waits on; then back, by what waits on it.
    current = pass % 2 === 0 ? sweep(current, before, 1) : sweep(current, after, -1);
    const crossings = countCrossings(current, segments);
    if (crossings < fewest) {
      fewest = crossings;
      best = current;
    }
  }
  return best;
}

/** One pass across the columns, `way` 1 rightward or -1 leftward, each reordered by the one just done. */
function sweep(columns: Columns, neighbours: Map<string, string[]>, way: 1 | -1): Columns {
  const next = columns.map((entries) => [...entries]);
  const layers = next.map((_, index) => index);
  for (const layer of way === 1 ? layers.slice(1) : layers.slice(0, -1).reverse()) {
    const side = next[layer - way] as string[];
    next[layer] = reorder(next[layer] as string[], neighbours, placesIn(side));
  }
  return next;
}

/**
 * The picture: where each issue sits and the line each link takes. `ids`
 * in the order to start from (the API's key order); links whose ends are
 * not among them are left out. Issues linked to nothing go in the first
 * column, below the rest.
 */
export function layOutGraph(ids: readonly string[], links: readonly GraphLink[]): GraphLayout {
  const unique = [...new Set(ids)];
  const drawn = cleanLinks(unique, links);
  const loops = loopLinks(unique, drawn);
  // Each link as the columns see it: a loop's link turned round, each pair once.
  const edges: [string, string][] = [];
  const edgeSeen = new Set<string>();
  for (const link of drawn) {
    const turned = loops.has(linkKey(link));
    const edge: [string, string] = turned
      ? [link.blockedId, link.blockerId]
      : [link.blockerId, link.blockedId];
    const key = `${edge[0]}>${edge[1]}`;
    if (edgeSeen.has(key)) continue;
    edgeSeen.add(key);
    edges.push(edge);
  }
  const layer = layersOf(unique, edges);
  const linked = new Set(edges.flat());
  const layerCount =
    unique.length === 0 ? 0 : Math.max(...unique.map((id) => layer.get(id) ?? 0)) + 1;
  const columns: Columns = Array.from({ length: layerCount }, () => []);
  for (const id of unique) if (linked.has(id)) columns[layer.get(id) ?? 0]?.push(id);

  // Waypoints for links that skip columns, so every line runs between neighbours.
  const segments: [string, string][] = [];
  const route = new Map<string, string[]>();
  edges.forEach(([from, to], index) => {
    const span = (layer.get(to) ?? 0) - (layer.get(from) ?? 0);
    const chain = [from];
    for (let step = 1; step < span; step++) {
      const waypoint = `~${index}:${step}`;
      columns[(layer.get(from) ?? 0) + step]?.push(waypoint);
      chain.push(waypoint);
    }
    chain.push(to);
    for (let at = 0; at + 1 < chain.length; at++)
      segments.push([chain[at] as string, chain[at + 1] as string]);
    route.set(`${from}>${to}`, chain);
  });

  const ordered = untangle(columns, segments);
  // Issues linked to nothing: below the first column, in the order given.
  if (layerCount > 0) {
    ordered[0] = [...(ordered[0] ?? []), ...unique.filter((id) => !linked.has(id))];
  }
  return place(ordered, drawn, loops, route);
}

/** Coordinates for every entry, each column centred against the tallest, and the lines through them. */
function place(
  columns: Columns,
  drawn: readonly GraphLink[],
  loops: Set<string>,
  route: Map<string, string[]>,
): GraphLayout {
  const room = (id: string) => (isWaypoint(id) ? WAYPOINT_ROOM : NODE_HEIGHT + ROW_GAP);
  const heights = columns.map((entries) => entries.reduce((sum, id) => sum + room(id), 0));
  const tallest = Math.max(0, ...heights);
  const centre = new Map<string, Point>();
  const nodes: PlacedNode[] = [];
  columns.forEach((entries, layer) => {
    const x = PADDING + layer * (NODE_WIDTH + COLUMN_GAP);
    let y = PADDING + (tallest - (heights[layer] ?? 0)) / 2;
    let row = 0;
    for (const id of entries) {
      if (isWaypoint(id)) {
        centre.set(id, { x: x + NODE_WIDTH / 2, y: y + WAYPOINT_ROOM / 2 });
      } else {
        centre.set(id, { x: x + NODE_WIDTH / 2, y: y + NODE_HEIGHT / 2 });
        nodes.push({ id, layer, row, x, y });
        row += 1;
      }
      y += room(id);
    }
  });
  const half = NODE_WIDTH / 2;
  const routed = drawn.map((link) => {
    const loop = loops.has(linkKey(link));
    const [from, to] = loop ? [link.blockedId, link.blockerId] : [link.blockerId, link.blockedId];
    const chain = route.get(`${from}>${to}`) ?? [from, to];
    const points = chain.map((id, index) => {
      const at = centre.get(id) ?? { x: 0, y: 0 };
      if (index === 0) return { x: at.x + half, y: at.y };
      if (index === chain.length - 1) return { x: at.x - half, y: at.y };
      return at;
    });
    return { ...link, loop, points: loop ? points.reverse() : points };
  });
  return {
    nodes,
    links: routed,
    width:
      columns.length === 0
        ? 0
        : PADDING * 2 + columns.length * NODE_WIDTH + (columns.length - 1) * COLUMN_GAP,
    height: columns.length === 0 ? 0 : PADDING * 2 + Math.max(0, tallest - ROW_GAP),
  };
}

/**
 * A title cut to fit on a card, with an ellipsis when it was cut. Counted in
 * characters as read (an emoji is one), so nothing is split in half.
 */
export function clipTitle(title: string, chars: number): string {
  const letters = Array.from(title.trim());
  if (letters.length <= chars) return letters.join('');
  return `${letters
    .slice(0, Math.max(1, chars - 1))
    .join('')
    .trimEnd()}…`;
}
