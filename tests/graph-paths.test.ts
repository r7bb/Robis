import { describe, expect, test } from 'bun:test';
import { capGraph } from '@robis/shared';
import { layOutGraph } from '@robis/web/features/graph/graph-layout.ts';
import {
  blockedIds,
  chainAround,
  longestOpenChain,
  reachable,
  stepFrom,
} from '@robis/web/features/graph/graph-paths.ts';

/**
 * What the graph works out: upstream and downstream (safe round a loop),
 * the longest chain of unfinished work, blocked issues, the arrow keys, and
 * the cap on a board too big to draw whole.
 */

const link = (blockerId: string, blockedId: string) => ({ blockerId, blockedId });
const open = (id: string) => ({ id, status: 'TODO' });
const done = (id: string) => ({ id, status: 'DONE' });

describe('upstream and downstream', () => {
  const links = [link('a', 'b'), link('b', 'c'), link('x', 'c'), link('c', 'd')];

  test('everything waited on, and everything waiting, however far', () => {
    expect([...reachable(links, 'c', 'up')].sort()).toEqual(['a', 'b', 'x']);
    expect([...reachable(links, 'b', 'down')].sort()).toEqual(['c', 'd']);
    // Focus on b: its chain, not x, which only shares a later issue with it.
    expect([...chainAround(links, 'b')].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  test('a loop ends the walk and never counts the issue itself', () => {
    const loop = [link('a', 'b'), link('b', 'a')];
    expect([...reachable(loop, 'a', 'down')]).toEqual(['b']);
    expect([...chainAround(loop, 'a')].sort()).toEqual(['a', 'b']);
  });
});

describe('the longest chain of unfinished work', () => {
  test('the most unfinished issues in a row, finished ones breaking it', () => {
    const issues = [open('a'), open('b'), open('c'), done('d'), open('e'), open('f')];
    const links = [link('a', 'b'), link('b', 'c'), link('c', 'd'), link('d', 'e'), link('e', 'f')];
    const chain = longestOpenChain(issues, links);
    expect(chain.ids).toEqual(['a', 'b', 'c']);
    expect([...chain.links]).toEqual(['a>b', 'b>c']);
  });

  test('ties go to issues earlier in the order', () => {
    const issues = [open('a'), open('b'), open('x'), open('y')];
    const chain = longestOpenChain(issues, [link('x', 'y'), link('a', 'b')]);
    expect(chain.ids).toEqual(['a', 'b']);
  });

  test('none without two linked unfinished issues', () => {
    expect(longestOpenChain([open('a'), done('b')], [link('a', 'b')]).ids).toEqual([]);
    expect(longestOpenChain([], []).ids).toEqual([]);
  });

  test('a loop does not run forever', () => {
    const issues = [open('a'), open('b'), open('c')];
    const chain = longestOpenChain(issues, [link('a', 'b'), link('b', 'c'), link('c', 'a')]);
    expect(chain.ids).toEqual(['a', 'b', 'c']);
  });
});

test('blocked: unfinished, and waiting on something unfinished', () => {
  const issues = [open('a'), open('b'), done('c'), open('d'), done('e')];
  const links = [link('a', 'b'), link('c', 'd'), link('a', 'e')];
  expect([...blockedIds(issues, links)]).toEqual(['b']);
});

describe('arrow keys', () => {
  const layout = layOutGraph(
    ['a', 'b', 'c', 'd'],
    [link('a', 'b'), link('a', 'c'), link('d', 'c')],
  );

  test('right to what it holds up, left to what it waits on', () => {
    expect(stepFrom(layout, 'a', 'right')).toBe('b');
    expect(['a', 'd']).toContain(stepFrom(layout, 'c', 'left') as string);
    expect(stepFrom(layout, 'b', 'right')).toBeNull();
    expect(stepFrom(layout, 'a', 'left')).toBeNull();
  });

  test('up and down within the column', () => {
    const below = stepFrom(layout, 'a', 'down');
    expect(below).toBe('d');
    expect(stepFrom(layout, 'd', 'up')).toBe('a');
    expect(stepFrom(layout, 'a', 'up')).toBeNull();
    expect(stepFrom(layout, 'nobody', 'down')).toBeNull();
  });
});

describe('the cap', () => {
  const node = (id: string, status: string, onBoard: boolean) => ({ id, status, onBoard });

  test('under it, everything is kept', () => {
    const nodes = [node('a', 'TODO', true), node('b', 'DONE', false)];
    const capped = capGraph(nodes, [link('a', 'b'), link('a', 'gone')], 5);
    expect(capped).toEqual({ nodes, links: [link('a', 'b')], total: 2, capped: false });
  });

  test('over it, the board’s own unfinished work is kept first, in the order given', () => {
    const nodes = [
      node('doneHere', 'DONE', true),
      node('openThere', 'IN_PROGRESS', false),
      node('openHere', 'TODO', true),
      node('doneThere', 'CANCELED', false),
    ];
    const capped = capGraph(
      nodes,
      [link('openHere', 'openThere'), link('doneHere', 'openHere')],
      2,
    );
    expect(capped.nodes.map((n) => n.id)).toEqual(['openThere', 'openHere']);
    expect(capped.links).toEqual([link('openHere', 'openThere')]);
    expect(capped.total).toBe(4);
    expect(capped.capped).toBe(true);
  });
});
