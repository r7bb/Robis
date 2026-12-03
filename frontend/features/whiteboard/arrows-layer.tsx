'use client';

import type { PointerEvent } from 'react';
import { INK } from './shape-style.ts';
import { arrowEnds, arrowHead, type Point, type Shape } from './whiteboard-model.ts';

/** How far from the line a press still picks the arrow, in board pixels. */
const HIT_WIDTH = 14;

const corners = (points: readonly Point[]) => points.map((p) => `${p.x},${p.y}`).join(' ');

/**
 * The arrows between shapes, drawn under them on one SVG that spans the
 * board. Each arrow is worked out from its two shapes every time they are
 * drawn, so it follows them as they move, here or on someone else's screen.
 */
export function ArrowsLayer({
  shapes,
  selectedId,
  draft,
  onPress,
}: {
  shapes: readonly Shape[];
  selectedId: string | null;
  /** The arrow being drawn: from a shape to the pointer. */
  draft: { from: Shape; to: Point } | null;
  onPress: (event: PointerEvent, shape: Shape) => void;
}) {
  const byId = new Map(shapes.map((s) => [s.id, s]));
  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 overflow-visible"
      width="1"
      height="1"
    >
      {shapes.map((arrow) => {
        if (arrow.kind !== 'arrow') return null;
        const from = byId.get(arrow.from ?? '');
        const to = byId.get(arrow.to ?? '');
        if (!from || !to) return null;
        const { start, end } = arrowEnds(from, to);
        const selected = arrow.id === selectedId;
        return (
          <g key={arrow.id} className={selected ? 'text-accent' : INK[arrow.colour]}>
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="transparent"
              strokeWidth={HIT_WIDTH}
              className="pointer-events-auto cursor-pointer"
              onPointerDown={(event) => onPress(event, arrow)}
            />
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke="currentColor"
              strokeWidth={selected ? 3 : 2}
              strokeLinecap="round"
            />
            <polygon points={corners(arrowHead(start, end))} fill="currentColor" />
          </g>
        );
      })}
      {draft ? (
        <line
          x1={draft.from.x + draft.from.w / 2}
          y1={draft.from.y + draft.from.h / 2}
          x2={draft.to.x}
          y2={draft.to.y}
          stroke="currentColor"
          strokeWidth={2}
          strokeDasharray="6 5"
          className="text-accent"
        />
      ) : null}
    </svg>
  );
}
