'use client';

import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { panBy, zoomTo } from '../../lib/photo-edit/crop.ts';
import { type Box, drawOverlays, hit, type Overlay } from '../../lib/photo-edit/overlays.ts';
import { drawEdit, type Edit } from '../../lib/photo-edit/render.ts';

/** How far an arrow key moves the picture, and a key or a wheel notch zooms it. */
const KEY_PAN_PX = 12;
const KEY_ZOOM = 0.1;
const WHEEL_ZOOM = 0.0015;
const LINE_PX = 16;
const MAX_DPR = 2;
/** The frame's height when not round; its width follows from its shape. */
const FRAME_HEIGHT = 'min(46dvh, 24rem)';

type Drag = { x: number; y: number; overlay: string | null };

/**
 * The photo in its frame, drawn as it will be saved, with its words and
 * stickers on top. Drag the photo (or use the arrow keys) to move it, the
 * wheel or + and - to zoom; drag a word or sticker to place it. A grid
 * shows while the photo moves.
 */
export function Preview({
  photo,
  edit,
  aspect,
  round,
  overlays = [],
  picked = null,
  onEdit,
  onPick,
  onMoveOverlay,
}: {
  photo: ImageBitmap;
  edit: Edit;
  aspect: number;
  round: boolean;
  overlays?: readonly Overlay[];
  picked?: string | null;
  onEdit: (change: (current: Edit) => Edit) => void;
  onPick?: (id: string | null) => void;
  /** An overlay dragged by a share of the frame across and down. */
  onMoveOverlay?: (id: string, dx: number, dy: number) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const boxes = useRef<Box[]>([]);
  const [moving, setMoving] = useState(false);
  const drag = useRef<Drag | null>(null);
  const photoSize = { width: photo.width, height: photo.height };

  // Drawn on the next frame after a change, never more than once a frame.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const frame = requestAnimationFrame(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const width = Math.round(element.clientWidth * dpr);
      const height = Math.round(element.clientHeight * dpr);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
      }
      drawEdit(element, photo, edit, aspect);
      const context = element.getContext('2d');
      if (!context) return;
      boxes.current = drawOverlays(context, overlays, width, height);
      const chosen = boxes.current.find((box) => box.id === picked);
      if (chosen) {
        // The one being changed, outlined so it is plain which.
        context.save();
        context.setLineDash([6 * dpr, 4 * dpr]);
        context.strokeStyle = 'rgba(255,255,255,0.85)';
        context.lineWidth = 1.5 * dpr;
        context.strokeRect(
          chosen.left,
          chosen.top,
          chosen.right - chosen.left,
          chosen.bottom - chosen.top,
        );
        context.restore();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [photo, edit, aspect, overlays, picked]);

  // The wheel zooms the picture rather than scrolling the page under it.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      // A wheel that scrolls by lines (Firefox's mouse) moves about 16 pixels a line.
      const delta = event.deltaMode === 1 ? event.deltaY * LINE_PX : event.deltaY;
      onEdit((e) => ({ ...e, framing: zoomTo(e.framing, e.framing.zoom - delta * WHEEL_ZOOM) }));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [onEdit]);

  const view = () => ({
    width: canvas.current?.clientWidth || 1,
    height: canvas.current?.clientHeight || 1,
  });
  const pan = (dx: number, dy: number) =>
    onEdit((e) => ({ ...e, framing: panBy(e.framing, dx, dy, view(), photoSize, aspect) }));
  const zoom = (by: number) =>
    onEdit((e) => ({ ...e, framing: zoomTo(e.framing, e.framing.zoom + by) }));

  const keys: Record<string, () => void> = {
    ArrowLeft: () => pan(KEY_PAN_PX, 0),
    ArrowRight: () => pan(-KEY_PAN_PX, 0),
    ArrowUp: () => pan(0, KEY_PAN_PX),
    ArrowDown: () => pan(0, -KEY_PAN_PX),
    '+': () => zoom(KEY_ZOOM),
    '=': () => zoom(KEY_ZOOM),
    '-': () => zoom(-KEY_ZOOM),
  };

  /** The overlay under a press, from the boxes last drawn (in the canvas's pixels). */
  function overlayAt(clientX: number, clientY: number): string | null {
    const element = canvas.current;
    if (!element || overlays.length === 0) return null;
    const rect = element.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * element.width;
    const y = ((clientY - rect.top) / rect.height) * element.height;
    return hit(boxes.current, x, y);
  }

  function release() {
    drag.current = null;
    setMoving(false);
  }

  const frame: CSSProperties = round ? {} : { height: FRAME_HEIGHT, aspectRatio: String(aspect) };

  return (
    <div
      style={frame}
      className={`relative mx-auto overflow-hidden bg-black ring-1 ring-line ${
        round ? 'h-64 w-64 rounded-full' : 'max-w-full rounded-2xl'
      }`}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label="Your photo. Drag or use the arrow keys to move it, the wheel or + and - to zoom. Drag a word or sticker to place it."
        onKeyDown={(event) => {
          const act = keys[event.key];
          if (!act) return;
          event.preventDefault();
          act();
        }}
        onPointerDown={(event) => {
          // One finger moves it; a second is ignored rather than making it jump.
          if (!event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          const overlay = overlayAt(event.clientX, event.clientY);
          onPick?.(overlay);
          drag.current = { x: event.clientX, y: event.clientY, overlay };
          setMoving(overlay === null);
        }}
        onPointerMove={(event) => {
          const current = drag.current;
          if (!current || !event.isPrimary) return;
          const dx = event.clientX - current.x;
          const dy = event.clientY - current.y;
          if (current.overlay) {
            const { width, height } = view();
            onMoveOverlay?.(current.overlay, dx / width, dy / height);
          } else {
            pan(dx, dy);
          }
          drag.current = { ...current, x: event.clientX, y: event.clientY };
        }}
        onPointerUp={release}
        onPointerCancel={release}
        className="h-full w-full cursor-grab touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-soft active:cursor-grabbing"
      />
      {/* Thirds, while it moves: where to put an eye or a horizon. */}
      <div
        aria-hidden="true"
        data-moving={moving}
        className="photo-thirds pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-200 data-[moving=true]:opacity-100"
      />
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/10 ${round ? 'rounded-full' : 'rounded-2xl'}`}
      />
    </div>
  );
}
