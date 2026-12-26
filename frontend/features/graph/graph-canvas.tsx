'use client';

import { CornersOutIcon, MinusIcon, PlusIcon } from '@phosphor-icons/react';
import {
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
} from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { type GraphLayout, linkKey, NODE_HEIGHT, NODE_WIDTH, type Point } from './graph-layout.ts';
import { type GraphIssue, GraphNode, type NodeLook } from './graph-node.tsx';
import { STEP_KEYS, stepFrom } from './graph-paths.ts';
import { bringIntoView, centreOn, fitView, ZOOM_STEP, zoomAt } from './pan-zoom.ts';
import { usePanZoom } from './use-pan-zoom.ts';

/** A line through its points, each stretch a soft S from one column to the next. */
function pathThrough(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (!first) return '';
  let d = `M${first.x},${first.y}`;
  let from = first;
  for (const to of rest) {
    const bend = (to.x - from.x) / 2;
    d += ` C${from.x + bend},${from.y} ${to.x - bend},${to.y} ${to.x},${to.y}`;
    from = to;
  }
  return d;
}

/** Keys that zoom and fit while the graph has focus, as its buttons do. */
const ZOOM_KEYS: Record<string, 'in' | 'out' | 'fit'> = {
  '+': 'in',
  '=': 'in',
  '-': 'out',
  '0': 'fit',
};

const ZOOM_BUTTON =
  'inline-flex size-11 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft sm:size-8';

/**
 * The graph itself: issues as cards, links as arrows from what is waited on
 * to what waits, in a frame that pans and zooms (see `usePanZoom`) with
 * buttons for those who would rather press. It opens fitted to its frame,
 * or centred on `centreId` when one is named; `placeKey` changing places it
 * again. Arrow keys follow the links from the card in focus, which is kept
 * in view.
 */
export function GraphCanvas({
  workspaceId,
  layout,
  issues,
  looks,
  critical,
  lit,
  centreId,
  placeKey,
  onOpen,
  onSelect,
}: {
  workspaceId: string;
  layout: GraphLayout;
  issues: ReadonlyMap<string, GraphIssue>;
  looks: (id: string) => NodeLook;
  /** The links on the longest chain, by `linkKey`, when it is shown. */
  critical: ReadonlySet<string>;
  /** The issues left lit by focus; null when nothing is faded. */
  lit: ReadonlySet<string> | null;
  centreId: string | null;
  placeKey: string;
  onOpen: (event: MouseEvent, id: string) => void;
  onSelect: (id: string) => void;
}) {
  const { t } = useT();
  const frame = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLAnchorElement>());
  const pan = usePanZoom(frame);
  const { setView, frameSize } = pan;
  const arrow = useId();

  const fit = useCallback(() => {
    const size = frameSize();
    setView(fitView(layout.width, layout.height, size.width, size.height));
  }, [frameSize, setView, layout.width, layout.height]);

  // Placed when first drawn and whenever what is drawn changes in kind.
  // biome-ignore lint/correctness/useExhaustiveDependencies: placed again only when placeKey says so
  useEffect(() => {
    const size = frameSize();
    const node = layout.nodes.find((n) => n.id === centreId);
    const fitted = fitView(layout.width, layout.height, size.width, size.height);
    if (!node) {
      setView(fitted, false);
      return;
    }
    const k = Math.max(fitted.k, 0.8);
    setView(
      centreOn(
        { x: 0, y: 0, k },
        node.x + NODE_WIDTH / 2,
        node.y + NODE_HEIGHT / 2,
        size.width,
        size.height,
      ),
      false,
    );
  }, [placeKey]);

  const zoom = (way: 'in' | 'out' | 'fit') => {
    if (way === 'fit') return fit();
    const size = frameSize();
    const factor = way === 'in' ? ZOOM_STEP : 1 / ZOOM_STEP;
    setView(zoomAt(pan.view, factor, size.width / 2, size.height / 2));
  };

  const register = useCallback((id: string, element: HTMLAnchorElement | null) => {
    if (element) cards.current.set(id, element);
    else cards.current.delete(id);
  }, []);

  function onCardFocus(id: string, _event: FocusEvent) {
    onSelect(id);
    const node = layout.nodes.find((n) => n.id === id);
    if (!node) return;
    const size = frameSize();
    const box = { x: node.x, y: node.y, width: NODE_WIDTH, height: NODE_HEIGHT };
    const next = bringIntoView(pan.view, box, size.width, size.height);
    if (next !== pan.view) setView(next);
  }

  function onCardKey(event: KeyboardEvent<HTMLAnchorElement>, id: string) {
    const step = STEP_KEYS[event.key];
    if (!step) return;
    event.preventDefault();
    const next = stepFrom(layout, id, step);
    if (next) cards.current.get(next)?.focus({ preventScroll: true });
  }

  function onFrameKey(event: KeyboardEvent<HTMLDivElement>) {
    const way = ZOOM_KEYS[event.key];
    if (!way || event.metaKey || event.ctrlKey || event.altKey) return;
    event.preventDefault();
    zoom(way);
  }

  const { view, smooth } = pan;
  return (
    <div className="relative overflow-hidden rounded-xl border border-line/70 bg-surface">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dragging and the wheel move the graph; the buttons below do the same, and the cards inside are links */}
      <div
        ref={frame}
        {...pan.handlers}
        onKeyDown={onFrameKey}
        // Focus moving to a card never scrolls the frame: the graph pans instead.
        onScroll={(event) => {
          event.currentTarget.scrollTop = 0;
          event.currentTarget.scrollLeft = 0;
        }}
        className="h-[62vh] min-h-80 cursor-grab touch-none select-none overflow-hidden active:cursor-grabbing sm:h-[68vh]"
      >
        <svg width="100%" height="100%" className="block">
          <title>{t('graph.label')}</title>
          <defs>
            {(['plain', 'critical'] as const).map((kind) => (
              <marker
                key={kind}
                id={`${arrow}-${kind}`}
                viewBox="0 0 10 10"
                refX={9}
                refY={5}
                markerWidth={7}
                markerHeight={7}
                orient="auto-start-reverse"
              >
                <path
                  d="M0,0 L10,5 L0,10 z"
                  className={kind === 'critical' ? 'fill-accent' : 'fill-muted'}
                />
              </marker>
            ))}
          </defs>
          <g
            style={{
              transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
              transformOrigin: '0 0',
            }}
            className={
              smooth
                ? 'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out'
                : ''
            }
          >
            <g className="pointer-events-none">
              {layout.links.map((link) => {
                const key = linkKey(link);
                const onChain = critical.has(key);
                const faded = lit !== null && !(lit.has(link.blockerId) && lit.has(link.blockedId));
                return (
                  <path
                    key={key}
                    d={pathThrough(link.points)}
                    markerEnd={`url(#${arrow}-${onChain ? 'critical' : 'plain'})`}
                    strokeWidth={onChain ? 2.5 : 1.5}
                    strokeDasharray={link.loop ? '4 4' : undefined}
                    className={`fill-none motion-safe:transition-opacity motion-safe:duration-[var(--micro)] ${
                      onChain ? 'stroke-accent' : link.loop ? 'stroke-rose-400' : 'stroke-muted/60'
                    } ${faded ? 'opacity-15' : 'opacity-100'}`}
                  />
                );
              })}
            </g>
            {layout.nodes.map((node) => {
              const issue = issues.get(node.id);
              if (!issue) return null;
              return (
                <GraphNode
                  key={node.id}
                  workspaceId={workspaceId}
                  issue={issue}
                  node={node}
                  look={looks(node.id)}
                  register={register}
                  onOpen={onOpen}
                  onSelect={onCardFocus}
                  onKey={onCardKey}
                />
              );
            })}
          </g>
        </svg>
      </div>
      <div className="absolute right-2 bottom-2 flex items-center gap-0.5 rounded-lg border border-line/70 bg-raised/95 p-0.5 shadow-card">
        <button
          type="button"
          onClick={() => zoom('out')}
          aria-label={t('graph.zoomOut')}
          title={t('graph.zoomOut')}
          className={ZOOM_BUTTON}
        >
          <MinusIcon size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => zoom('in')}
          aria-label={t('graph.zoomIn')}
          title={t('graph.zoomIn')}
          className={ZOOM_BUTTON}
        >
          <PlusIcon size={16} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => zoom('fit')}
          aria-label={t('graph.fit')}
          title={t('graph.fit')}
          className={ZOOM_BUTTON}
        >
          <CornersOutIcon size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
