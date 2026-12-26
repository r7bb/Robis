import { describe, expect, test } from 'bun:test';
import {
  cleanLinks,
  clipTitle,
  countCrossings,
  type GraphLayout,
  layOutGraph,
  loopLinks,
  NODE_HEIGHT,
  NODE_WIDTH,
} from '@robis/web/features/graph/graph-layout.ts';

/**
 * The graph's layout: columns by the longest chain of waiting, fewer
 * crossings after reordering, loops and lone issues handled, and the same
 * picture every time for the same input.
 */

const link = (blockerId: string, blockedId: string) => ({ blockerId, blockedId });
const at = (layout: GraphLayout, id: string) => {
  const node = layout.nodes.find((n) => n.id === id);
  if (!node) throw new Error(`no ${id}`);
  return node;
};

describe('columns', () => {
  test('each issue sits one column past the furthest issue it waits on', () => {
    // a → b → c, and a → c directly: c still goes after b.
    const layout = layOutGraph(['a', 'b', 'c'], [link('a', 'b'), link('b', 'c'), link('a', 'c')]);
    expect(at(layout, 'a').layer).toBe(0);
    expect(at(layout, 'b').layer).toBe(1);
    expect(at(layout, 'c').layer).toBe(2);
    expect(at(layout, 'c').x).toBeGreaterThan(at(layout, 'b').x);
  });

  test('a link that skips a column bends through it, from edge to edge', () => {
    const layout = layOutGraph(['a', 'b', 'c'], [link('a', 'b'), link('b', 'c'), link('a', 'c')]);
    const long = layout.links.find((l) => l.blockerId === 'a' && l.blockedId === 'c');
    expect(long?.points).toHaveLength(3);
    const [start, , end] = long?.points ?? [];
    expect(start?.x).toBe(at(layout, 'a').x + NODE_WIDTH);
    expect(end?.x).toBe(at(layout, 'c').x);
    expect(end?.y).toBe(at(layout, 'c').y + NODE_HEIGHT / 2);
  });

  test('nodes come in reading order, column by column, top to bottom', () => {
    const layout = layOutGraph(['c', 'b', 'a'], [link('a', 'b'), link('a', 'c')]);
    expect(layout.nodes.map((n) => [n.layer, n.row])).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
    ]);
    expect(layout.width).toBeGreaterThan(NODE_WIDTH * 2);
    expect(layout.height).toBeGreaterThan(NODE_HEIGHT);
  });
});

describe('fewer crossings', () => {
  test('a crossed pair is untangled', () => {
    // Started crossed: a above b, but y (waiting on b) above x (waiting on a).
    const links = [link('a', 'x'), link('b', 'y')];
    const layout = layOutGraph(['a', 'b', 'y', 'x'], links);
    expect(at(layout, 'x').y).toBeLessThan(at(layout, 'y').y);
    const columns = [
      layout.nodes.filter((n) => n.layer === 0).map((n) => n.id),
      layout.nodes.filter((n) => n.layer === 1).map((n) => n.id),
    ];
    expect(
      countCrossings(
        columns,
        links.map((l) => [l.blockerId, l.blockedId]),
      ),
    ).toBe(0);
  });

  test('crossings are counted between neighbouring columns', () => {
    expect(
      countCrossings(
        [
          ['a', 'b'],
          ['x', 'y'],
        ],
        [
          ['a', 'y'],
          ['b', 'x'],
        ],
      ),
    ).toBe(1);
  });
});

describe('awkward input', () => {
  test('a loop is turned round so the layout ends, and drawn marked', () => {
    const links = [link('a', 'b'), link('b', 'c'), link('c', 'a')];
    expect([...loopLinks(['a', 'b', 'c'], links)]).toEqual(['c>a']);
    const layout = layOutGraph(['a', 'b', 'c'], links);
    expect(layout.nodes).toHaveLength(3);
    expect(layout.links.filter((l) => l.loop).map((l) => l.blockerId)).toEqual(['c']);
    // Drawn from c back to a: it starts at c and ends at a.
    const back = layout.links.find((l) => l.loop);
    expect(back?.points[0]?.x).toBe(at(layout, 'c').x);
    expect(back?.points.at(-1)?.x).toBe(at(layout, 'a').x + NODE_WIDTH);
  });

  test('issues linked to nothing go below the first column', () => {
    const layout = layOutGraph(['lone', 'a', 'b'], [link('a', 'b')]);
    expect(at(layout, 'lone').layer).toBe(0);
    expect(at(layout, 'lone').row).toBe(1);
    expect(at(layout, 'a').row).toBe(0);
  });

  test('only lone issues: one column; nothing: an empty picture', () => {
    const lone = layOutGraph(['a', 'b'], []);
    expect(lone.nodes.map((n) => [n.layer, n.row])).toEqual([
      [0, 0],
      [0, 1],
    ]);
    expect(layOutGraph([], [])).toEqual({ nodes: [], links: [], width: 0, height: 0 });
  });

  test('self links, repeats and links to unknown issues are left out', () => {
    expect(
      cleanLinks(['a', 'b'], [link('a', 'a'), link('a', 'b'), link('a', 'b'), link('a', 'zz')]),
    ).toEqual([link('a', 'b')]);
    const layout = layOutGraph(['a', 'a', 'b'], [link('a', 'a'), link('a', 'b'), link('b', 'q')]);
    expect(layout.nodes.map((n) => n.id)).toEqual(['a', 'b']);
    expect(layout.links).toHaveLength(1);
  });

  test('a long chain lays out without running out of stack', () => {
    const ids = Array.from({ length: 3000 }, (_, i) => `n${i}`);
    const links = ids.slice(1).map((id, i) => link(ids[i] as string, id));
    const layout = layOutGraph(ids, links);
    expect(at(layout, 'n2999').layer).toBe(2999);
  });
});

describe('determinism', () => {
  test('the same input gives the same picture', () => {
    const ids = Array.from({ length: 40 }, (_, i) => `i${i}`);
    const links = ids.flatMap((id, i) =>
      [(i * 7) % 40, (i * 13 + 5) % 40].filter((j) => j > i).map((j) => link(id, ids[j] as string)),
    );
    expect(layOutGraph(ids, links)).toEqual(layOutGraph(ids, links));
    expect(JSON.stringify(layOutGraph(ids, links))).toBe(
      JSON.stringify(layOutGraph([...ids], [...links])),
    );
  });
});

test('a long title is cut to fit, never inside an emoji', () => {
  expect(clipTitle('Ship it', 10)).toBe('Ship it');
  expect(clipTitle('Ship the whole thing today', 10)).toBe('Ship the…');
  expect(clipTitle('🚀🚀🚀🚀', 3)).toBe('🚀🚀…');
});
