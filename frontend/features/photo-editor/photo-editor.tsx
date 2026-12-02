'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { NEUTRAL } from '../../lib/photo-edit/color.ts';
import { panBy, zoomTo } from '../../lib/photo-edit/crop.ts';
import { drawEdit, EDIT_START, type Edit, exportEdit } from '../../lib/photo-edit/render.ts';
import { segmentedStyle } from '../../lib/segmented.ts';
import { AdjustSliders } from './adjust-sliders.tsx';
import { LookStrip } from './look-strip.tsx';
import { usePhoto } from './use-photo.ts';

/** How far an arrow key moves the picture, and a key or a wheel notch zooms it. */
const KEY_PAN_PX = 12;
const KEY_ZOOM = 0.1;
const WHEEL_ZOOM = 0.0015;
const LINE_PX = 16;
const MAX_DPR = 2;

type Tab = 'looks' | 'adjust';

/**
 * Edit a photo before it is used: move and zoom it in its frame, turn it,
 * give it a look (one of them a cartoon), and adjust it. All on the device;
 * the photo leaves only as the finished picture. Used for a picture of you
 * (a circle) and for a story (a tall frame).
 */
export function PhotoEditor({
  source,
  aspect,
  round = false,
  output,
  doneLabel,
  busy = false,
  onDone,
  onCancel,
}: {
  source: Blob;
  /** The frame's width over its height. */
  aspect: number;
  /** Shown as a circle, as a picture of you is. */
  round?: boolean;
  output: { width: number; height: number };
  doneLabel: string;
  busy?: boolean;
  onDone: (edited: Blob) => void;
  onCancel: () => void;
}) {
  const decoded = usePhoto(source);
  const [edit, setEdit] = useState<Edit>(EDIT_START);
  const [tab, setTab] = useState<Tab>('looks');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const tabsId = useId();

  if (decoded.state === 'failed') {
    return (
      <div className="space-y-3 text-center">
        <p role="alert" className="text-sm text-danger-soft">
          This browser could not open that picture. Try a JPEG or PNG.
        </p>
        <button type="button" onClick={onCancel} className="text-sm text-muted hover:text-content">
          Choose another
        </button>
      </div>
    );
  }
  if (decoded.state === 'loading') {
    return (
      <div
        aria-busy="true"
        className={`mx-auto animate-pulse bg-surface motion-reduce:animate-none ${round ? 'h-64 w-64 rounded-full' : 'aspect-[9/16] h-[min(46dvh,24rem)] rounded-2xl'}`}
      />
    );
  }

  const { photo } = decoded;
  async function finish() {
    setSaving(true);
    setFailed(false);
    try {
      // One frame first, so "Saving…" shows before the drawing takes the thread.
      await new Promise((resolve) => setTimeout(resolve, 0));
      onDone(await exportEdit(photo, edit, aspect, output));
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  const edited =
    edit.lookId !== 'original' || edit.framing !== EDIT_START.framing || edit.sliders !== NEUTRAL;
  const quiet =
    'rounded-lg px-3 py-2 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-40';

  return (
    <div className="photo-editor space-y-4">
      <Preview photo={photo} edit={edit} aspect={aspect} round={round} onEdit={setEdit} />

      <div className="flex items-center gap-3">
        <label className="flex flex-1 items-center gap-3 text-xs text-muted">
          <span>Zoom</span>
          <input
            type="range"
            min={1}
            max={4}
            step={0.01}
            value={edit.framing.zoom}
            onChange={(event) =>
              setEdit((e) => ({ ...e, framing: zoomTo(e.framing, Number(event.target.value)) }))
            }
            className="photo-slider w-full"
          />
        </label>
        <button
          type="button"
          onClick={() =>
            setEdit((e) => ({
              ...e,
              // Turned, the old position means nothing; it starts centred.
              framing: { ...e.framing, x: 0, y: 0, turns: (e.framing.turns + 1) % 4 },
            }))
          }
          className="rounded-lg border border-line px-3 py-1.5 text-xs text-content transition-[background-color,transform] hover:bg-surface active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          Turn
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Edit"
        className="segmented grid grid-cols-2 gap-1 rounded-lg bg-surface p-1"
        style={segmentedStyle(2, tab === 'looks' ? 0 : 1)}
      >
        {(['looks', 'adjust'] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            id={`${tabsId}-${name}`}
            aria-selected={tab === name}
            aria-controls={`${tabsId}-panel`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
              event.preventDefault();
              const other = name === 'looks' ? 'adjust' : 'looks';
              setTab(other);
              document.getElementById(`${tabsId}-${other}`)?.focus();
            }}
            className={`rounded-md py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              tab === name ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {name === 'looks' ? 'Looks' : 'Adjust'}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${tabsId}-panel`}
        aria-labelledby={`${tabsId}-${tab}`}
        className="min-h-[6.5rem]"
      >
        {tab === 'looks' ? (
          <LookStrip
            photo={photo}
            edit={edit}
            aspect={aspect}
            onChoose={(lookId) => setEdit((e) => ({ ...e, lookId }))}
          />
        ) : (
          <AdjustSliders
            value={edit.sliders}
            onChange={(sliders) => setEdit((e) => ({ ...e, sliders }))}
          />
        )}
      </div>

      {failed ? (
        <p role="alert" className="text-sm text-danger-soft">
          The photo could not be saved. Try again.
        </p>
      ) : null}

      <div className="flex items-center gap-2">
        <button type="button" onClick={onCancel} className={quiet}>
          Cancel
        </button>
        <button
          type="button"
          disabled={!edited}
          onClick={() => setEdit(EDIT_START)}
          className={quiet}
        >
          Start again
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => void finish()}
          disabled={saving || busy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-contrast transition-[background-color,transform] hover:bg-accent-hover active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
        >
          {saving || busy ? 'Saving…' : doneLabel}
        </button>
      </div>
    </div>
  );
}

/**
 * The photo in its frame, drawn as it will be saved. Drag it (or use the
 * arrow keys) to move it, and the wheel or + and - to zoom; a grid shows
 * while it moves.
 */
function Preview({
  photo,
  edit,
  aspect,
  round,
  onEdit,
}: {
  photo: ImageBitmap;
  edit: Edit;
  aspect: number;
  round: boolean;
  onEdit: (change: (current: Edit) => Edit) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [moving, setMoving] = useState(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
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
    });
    return () => cancelAnimationFrame(frame);
  }, [photo, edit, aspect]);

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

  const keys: Record<string, () => void> = {
    ArrowLeft: () => pan(KEY_PAN_PX, 0),
    ArrowRight: () => pan(-KEY_PAN_PX, 0),
    ArrowUp: () => pan(0, KEY_PAN_PX),
    ArrowDown: () => pan(0, -KEY_PAN_PX),
    '+': () => onEdit((e) => ({ ...e, framing: zoomTo(e.framing, e.framing.zoom + KEY_ZOOM) })),
    '=': () => onEdit((e) => ({ ...e, framing: zoomTo(e.framing, e.framing.zoom + KEY_ZOOM) })),
    '-': () => onEdit((e) => ({ ...e, framing: zoomTo(e.framing, e.framing.zoom - KEY_ZOOM) })),
  };

  return (
    <div
      className={`relative mx-auto overflow-hidden bg-black ring-1 ring-line ${
        round ? 'h-64 w-64 rounded-full' : 'aspect-[9/16] h-[min(46dvh,24rem)] rounded-2xl'
      }`}
    >
      <canvas
        ref={canvas}
        tabIndex={0}
        role="img"
        aria-label="Your photo. Drag or use the arrow keys to move it, the wheel or + and - to zoom."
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
          drag.current = { x: event.clientX, y: event.clientY };
          setMoving(true);
        }}
        onPointerMove={(event) => {
          if (!drag.current || !event.isPrimary) return;
          pan(event.clientX - drag.current.x, event.clientY - drag.current.y);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={() => {
          drag.current = null;
          setMoving(false);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setMoving(false);
        }}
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
