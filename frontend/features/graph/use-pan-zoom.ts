'use client';

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { DRAG_SLOP, panBy, spread, type View, wheelFactor, zoomAt } from './pan-zoom.ts';

type Spot = { x: number; y: number };

/** Where a gesture began: the view then, and each finger or pointer then. */
type Start = { view: View; spots: Map<number, Spot> };

/** The middle of two spots. */
const middle = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Moving about the graph in its frame: the wheel (and a trackpad's pinch)
 * zooms round the pointer, one finger or the mouse drags it along, two
 * fingers pinch it bigger or smaller. A press that moves past a few pixels
 * is a drag, and the click it ends in does not open the issue under it.
 * `smooth` says whether the latest change may glide (a button, a key) or
 * must follow the hand at once (a drag, the wheel).
 */
export function usePanZoom(frame: RefObject<HTMLDivElement | null>) {
  const [state, setState] = useState<{ view: View; smooth: boolean }>({
    view: { x: 0, y: 0, k: 1 },
    smooth: false,
  });
  const latest = useRef(state.view);
  latest.current = state.view;
  const spots = useRef(new Map<number, Spot>());
  const start = useRef<Start | null>(null);
  const dragged = useRef(false);

  const setView = useCallback((view: View, smooth = true) => setState({ view, smooth }), []);

  // Non-passive, so the page does not scroll while the wheel zooms the graph.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const factor = wheelFactor(event.deltaY, event.deltaMode, event.ctrlKey);
      setState((now) => ({
        view: zoomAt(now.view, factor, event.clientX - box.left, event.clientY - box.top),
        smooth: false,
      }));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [frame]);

  const spotOf = (event: ReactPointerEvent) => {
    const box = frame.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };
  // A finger added or lifted starts the gesture again from here, so nothing jumps.
  const restart = () => {
    start.current =
      spots.current.size > 0 ? { view: latest.current, spots: new Map(spots.current) } : null;
  };

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (spots.current.size === 0) dragged.current = false;
    spots.current.set(event.pointerId, spotOf(event));
    restart();
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!spots.current.has(event.pointerId) || !start.current) return;
    spots.current.set(event.pointerId, spotOf(event));
    const began = start.current;
    const [first, second] = [...spots.current.values()];
    const [firstThen, secondThen] = [...began.spots.values()];
    if (!first || !firstThen) return;
    if (second && secondThen) {
      // Two fingers: follow their middle, and grow as they spread.
      dragged.current = true;
      const now = middle(first, second);
      const then = middle(firstThen, secondThen);
      const moved = panBy(began.view, now.x - then.x, now.y - then.y);
      const factor = spread(first, second) / Math.max(1, spread(firstThen, secondThen));
      setView(zoomAt(moved, factor, now.x, now.y), false);
      return;
    }
    const dx = first.x - firstThen.x;
    const dy = first.y - firstThen.y;
    if (!dragged.current && Math.hypot(dx, dy) < DRAG_SLOP) return;
    if (!dragged.current) {
      dragged.current = true;
      // Held from here, so the drag goes on past the frame's edge.
      frame.current?.setPointerCapture?.(event.pointerId);
    }
    setView(panBy(began.view, dx, dy), false);
  }

  function onPointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    if (!spots.current.delete(event.pointerId)) return;
    restart();
  }

  /** The click that ends a drag opens nothing. */
  function onClickCapture(event: ReactMouseEvent) {
    if (!dragged.current) return;
    event.preventDefault();
    event.stopPropagation();
    dragged.current = false;
  }

  return {
    view: state.view,
    smooth: state.smooth,
    setView,
    /** The frame's own size, measured when asked. */
    frameSize: () => ({
      width: frame.current?.clientWidth ?? 0,
      height: frame.current?.clientHeight ?? 0,
    }),
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      onClickCapture,
      // A link dragged would be carried off as a link: the drag moves the graph instead.
      onDragStart: (event: ReactMouseEvent) => event.preventDefault(),
    },
  };
}
