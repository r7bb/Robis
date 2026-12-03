'use client';

import type { DocumentAwareness } from '@robis/shared';
import { type PointerEvent, type RefObject, useRef } from 'react';
import type { Tool } from './tools.ts';
import {
  type Colour,
  moved,
  newArrow,
  newShape,
  type Point,
  resized,
  type Shape,
  shapeAt,
  toBoard,
  topZ,
  type View,
} from './whiteboard-model.ts';

/** How often a move in progress reaches the others: smooth enough to watch, light on the wire. */
const SEND_EVERY_MS = 50;
/** How often your pointer's place reaches the others. */
const POINT_EVERY_MS = 60;

/** What the pointer that pressed is doing; any other finger is ignored until it lets go. */
type Gesture = { pointerId: number } & (
  | { kind: 'pan'; from: Point; view: View }
  | { kind: 'move' | 'resize'; from: Point; shape: Shape; sentAt: number; last: Shape | null }
  | { kind: 'arrow'; from: Shape }
);

/** Only what a move or a resize changes, so nothing else on the shape is overwritten. */
const fieldsOf = (kind: 'move' | 'resize', shape: Shape) =>
  kind === 'move' ? { x: shape.x, y: shape.y, z: shape.z } : { w: shape.w, h: shape.h };

export type BoardControls = {
  boardRef: RefObject<HTMLDivElement | null>;
  view: View;
  setView: (view: View) => void;
  shapes: readonly Shape[];
  change: (added: readonly Shape[], removed?: readonly string[]) => void;
  update: (id: string, fields: Partial<Omit<Shape, 'id' | 'kind'>>) => void;
  tool: Tool;
  setTool: (tool: Tool) => void;
  colour: Colour;
  select: (id: string | null) => void;
  /** A shape just placed: chosen, and open to write on when it holds words. */
  placed: (shape: Shape) => void;
  setPreview: (shape: Shape | null) => void;
  setDraft: (draft: { from: Shape; to: Point } | null) => void;
  report: (state: DocumentAwareness) => void;
};

/**
 * What the pointer does on the board: place a shape with a shape tool,
 * pick one up and move it, size it from its corner, draw an arrow from
 * one shape to another, or drag the empty board to look elsewhere. A move
 * shows at once here and reaches the others a few times a second; the
 * last position is always sent when the pointer lets go.
 */
export function useBoardPointer(controls: BoardControls) {
  const gesture = useRef<Gesture | null>(null);
  const pointAt = useRef(0);
  const c = controls;

  const screenOf = (event: PointerEvent): Point => {
    const box = c.boardRef.current?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };

  const hold = (event: PointerEvent) => {
    c.boardRef.current?.focus({ preventScroll: true });
    c.boardRef.current?.setPointerCapture(event.pointerId);
  };

  function onBoardDown(event: PointerEvent) {
    if (gesture.current || (event.button !== 0 && event.button !== 1)) return;
    hold(event);
    const screen = screenOf(event);
    if (event.button === 0 && c.tool !== 'select' && c.tool !== 'arrow') {
      const shape = newShape(
        c.tool,
        toBoard(c.view, screen),
        crypto.randomUUID(),
        topZ(c.shapes),
        c.colour,
      );
      c.change([shape]);
      c.setTool('select');
      c.placed(shape);
      return;
    }
    c.select(null);
    gesture.current = { pointerId: event.pointerId, kind: 'pan', from: screen, view: c.view };
  }

  function onShapeDown(event: PointerEvent, shape: Shape) {
    event.stopPropagation();
    if (gesture.current || event.button !== 0) return;
    hold(event);
    if (c.tool === 'arrow' && shape.kind !== 'arrow') {
      gesture.current = { pointerId: event.pointerId, kind: 'arrow', from: shape };
      c.setDraft({ from: shape, to: toBoard(c.view, screenOf(event)) });
      return;
    }
    c.select(shape.id);
    if (shape.kind === 'arrow') return;
    // Picked up: it comes to the top as it moves.
    const lifted = { ...shape, z: topZ(c.shapes) };
    gesture.current = {
      pointerId: event.pointerId,
      kind: 'move',
      from: screenOf(event),
      shape: lifted,
      sentAt: 0,
      last: null,
    };
  }

  function onResizeDown(event: PointerEvent, shape: Shape) {
    event.stopPropagation();
    if (gesture.current) return;
    hold(event);
    gesture.current = {
      pointerId: event.pointerId,
      kind: 'resize',
      from: screenOf(event),
      shape,
      sentAt: 0,
      last: null,
    };
  }

  function tellPoint(screen: Point) {
    const now = performance.now();
    if (now - pointAt.current < POINT_EVERY_MS) return;
    pointAt.current = now;
    const at = toBoard(c.view, screen);
    c.report({ cursor: null, point: { x: Math.round(at.x), y: Math.round(at.y) } });
  }

  function onMove(event: PointerEvent) {
    const screen = screenOf(event);
    tellPoint(screen);
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    if (g.kind === 'pan') {
      c.setView({
        ...g.view,
        x: g.view.x + screen.x - g.from.x,
        y: g.view.y + screen.y - g.from.y,
      });
      return;
    }
    if (g.kind === 'arrow') {
      c.setDraft({ from: g.from, to: toBoard(c.view, screen) });
      return;
    }
    const dx = (screen.x - g.from.x) / c.view.zoom;
    const dy = (screen.y - g.from.y) / c.view.zoom;
    const next =
      g.kind === 'move' ? moved(g.shape, dx, dy) : resized(g.shape, g.shape.w + dx, g.shape.h + dy);
    g.last = next;
    c.setPreview(next);
    const now = performance.now();
    if (now - g.sentAt >= SEND_EVERY_MS) {
      g.sentAt = now;
      c.update(next.id, fieldsOf(g.kind, next));
    }
  }

  function onUp(event: PointerEvent) {
    const g = gesture.current;
    if (!g || g.pointerId !== event.pointerId) return;
    gesture.current = null;
    if (g.kind === 'arrow') {
      c.setDraft(null);
      // One arrow, then back to choosing, as after placing a shape.
      c.setTool('select');
      const target = shapeAt(c.shapes, toBoard(c.view, screenOf(event)));
      if (target && target.id !== g.from.id) {
        c.change([newArrow(crypto.randomUUID(), g.from.id, target.id, topZ(c.shapes), c.colour)]);
      }
      return;
    }
    if (g.kind !== 'pan' && g.last) c.update(g.last.id, fieldsOf(g.kind, g.last));
    c.setPreview(null);
  }

  /** The browser took the pointer away (a scroll, a system gesture): nothing is committed. */
  function onCancel(event: PointerEvent) {
    if (gesture.current?.pointerId !== event.pointerId) return;
    gesture.current = null;
    c.setPreview(null);
    c.setDraft(null);
  }

  function onLeave() {
    c.report({ cursor: null, point: null });
  }

  return { onBoardDown, onShapeDown, onResizeDown, onMove, onUp, onCancel, onLeave };
}
