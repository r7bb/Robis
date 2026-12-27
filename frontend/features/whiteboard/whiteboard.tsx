'use client';

import { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { useMyId } from '../../lib/use-people.ts';
import { useSharedDoc } from '../../lib/use-shared-doc.ts';
import { LiveStatus } from '../documents/live-status.tsx';
import { ArrowsLayer } from './arrows-layer.tsx';
import { type KeyAction, keyAction } from './board-keys.ts';
import { LivePointers } from './live-pointers.tsx';
import { ShapeView } from './shape-view.tsx';
import { Toolbar, ZoomControls } from './toolbar.tsx';
import type { Tool } from './tools.ts';
import { useBoard } from './use-board.ts';
import { useBoardPointer } from './use-board-pointer.ts';
import {
  type Colour,
  fitted,
  moved,
  newShape,
  type Point,
  removalOf,
  type Shape,
  toBoard,
  topZ,
  type View,
  withText,
  zoomedAt,
} from './whiteboard-model.ts';

/** How strongly a pinch or Ctrl-scroll zooms. */
const WHEEL_ZOOM = 0.0025;

/** A wheel turned over the board pans it; pinched, or with Ctrl or Cmd held, it zooms. */
function useWheel(
  board: React.RefObject<HTMLDivElement | null>,
  setView: (f: (v: View) => View) => void,
) {
  useEffect(() => {
    const element = board.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = element.getBoundingClientRect();
      const at = { x: event.clientX - box.left, y: event.clientY - box.top };
      if (event.ctrlKey || event.metaKey) {
        setView((view) => zoomedAt(view, Math.exp(-event.deltaY * WHEEL_ZOOM), at));
      } else {
        setView((view) => ({ ...view, x: view.x - event.deltaX, y: view.y - event.deltaY }));
      }
    };
    // Not passive: the page must not scroll, nor the browser zoom, while the board does.
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [board, setView]);
}

/**
 * A live whiteboard: notes, boxes, ovals, words and arrows on an endless
 * board, everyone's changes merging as they make them, everyone's pointer
 * in view. The shapes live in the document's shared CRDT, so it saves,
 * syncs and comes back exactly as a text document does.
 */
export function Whiteboard({
  workspaceId,
  documentId,
}: {
  workspaceId: string;
  documentId: string;
}) {
  const { t, plural } = useT();
  const { doc, revision, connected, collaborators, report } = useSharedDoc(workspaceId, documentId);
  const { shapes, change, update } = useBoard(doc, revision);
  const me = useMyId() ?? undefined;
  const boardRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const [tool, setTool] = useState<Tool>('select');
  const [colour, setColour] = useState<Colour>('yellow');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [placedId, setPlacedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<Shape | null>(null);
  const [draft, setDraft] = useState<{ from: Shape; to: Point } | null>(null);
  useWheel(boardRef, setView);

  const shown = useMemo(
    () => (preview ? shapes.map((s) => (s.id === preview.id ? preview : s)) : shapes),
    [shapes, preview],
  );
  const selected = shown.find((s) => s.id === selectedId) ?? null;

  const fit = useCallback(() => {
    const box = boardRef.current?.getBoundingClientRect();
    if (box) setView(fitted(shapes, box.width, box.height));
  }, [shapes]);

  // Open on everything in view, once the board has arrived.
  const opened = useRef(false);
  useEffect(() => {
    if (!connected || opened.current) return;
    opened.current = true;
    fit();
  }, [connected, fit]);

  const placed = useCallback((shape: Shape) => {
    setSelectedId(shape.id);
    setPlacedId(shape.id);
    if (shape.kind === 'note' || shape.kind === 'text') setEditingId(shape.id);
  }, []);

  const pointer = useBoardPointer({
    boardRef,
    view,
    setView,
    shapes,
    change,
    update,
    tool,
    setTool,
    colour,
    select: setSelectedId,
    placed,
    setPreview,
    setDraft,
    report,
  });

  function remove() {
    if (!selected) return;
    change([], removalOf(shapes, selected.id));
    setSelectedId(null);
  }

  function chooseColour(next: Colour) {
    setColour(next);
    // A chosen shape takes the colour too.
    if (selected) update(selected.id, { colour: next });
  }

  /** Enter with a shape tool: place one in the middle of what is in view. */
  function placeInMiddle(kind: Exclude<Tool, 'select' | 'arrow'>) {
    const at = toBoard(view, middle());
    const shape = newShape(kind, at, crypto.randomUUID(), topZ(shapes), colour);
    change([shape]);
    setTool('select');
    placed(shape);
  }

  function step(by: 1 | -1) {
    const boxes = shapes.filter((s) => s.kind !== 'arrow');
    if (boxes.length === 0) return;
    const at = boxes.findIndex((s) => s.id === selectedId);
    setSelectedId(boxes[(at + by + boxes.length) % boxes.length]!.id);
  }

  /** The middle of the board's box, on screen. */
  function middle(): Point {
    const box = boardRef.current?.getBoundingClientRect();
    return { x: (box?.width ?? 0) / 2, y: (box?.height ?? 0) / 2 };
  }

  /** Enter: place the tool's shape, or write on the chosen one. */
  function enter() {
    if (tool !== 'select' && tool !== 'arrow') return placeInMiddle(tool);
    if (selected && selected.kind !== 'arrow') setEditingId(selected.id);
  }

  function nudge(dx: number, dy: number) {
    if (!selected || selected.kind === 'arrow') return;
    const { x, y } = moved(selected, dx, dy);
    update(selected.id, { x, y });
  }

  function act(action: KeyAction) {
    switch (action.type) {
      case 'tool':
        return setTool(action.tool);
      case 'delete':
        return remove();
      case 'escape':
        setSelectedId(null);
        return setTool('select');
      case 'enter':
        return enter();
      case 'nudge':
        return nudge(action.dx, action.dy);
      case 'cycle':
        return step(action.step);
      case 'zoom':
        return setView((v) => zoomedAt(v, action.factor, middle()));
      case 'fit':
        return fit();
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget || editingId) return;
    const action = keyAction(event);
    if (!action) return;
    event.preventDefault();
    act(action);
  }

  const summary = selected
    ? selected.text
      ? t('whiteboard.chosenText', {
          kind: t(`whiteboard.tool.${selected.kind}`),
          text: selected.text,
        })
      : t('whiteboard.chosen', { kind: t(`whiteboard.tool.${selected.kind}`) })
    : plural('whiteboard.shapes', shapes.filter((s) => s.kind !== 'arrow').length);
  const others = collaborators.filter((person) => person.userId !== me).length;

  return (
    <section aria-label={t('whiteboard.label')} className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <LiveStatus connected={connected} others={others} verb="here" />
        <p className="hidden text-xs text-faint sm:block">{t('whiteboard.hint')}</p>
      </div>
      <div className="relative">
        <div
          ref={boardRef}
          role="application"
          // A finger drawing or panning here is the board's: never a swipe back or a pull to refresh.
          data-no-tab-swipe=""
          aria-roledescription={t('whiteboard.role')}
          aria-label={t('whiteboard.keys')}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: role=application is a focusable widget that takes its own keys
          tabIndex={0}
          onKeyDown={onKeyDown}
          onPointerDown={pointer.onBoardDown}
          // The board takes focus itself (use-board-pointer.ts); the browser's own
          // focus on press would pull it from a shape just opened for words.
          onMouseDown={(event) => {
            if (!(event.target instanceof HTMLTextAreaElement)) event.preventDefault();
          }}
          onPointerMove={pointer.onMove}
          onPointerUp={pointer.onUp}
          onPointerCancel={pointer.onCancel}
          onPointerLeave={pointer.onLeave}
          className={`whiteboard relative h-[calc(100dvh-17rem)] min-h-[26rem] md:h-[calc(100dvh-14rem)] touch-none overflow-hidden rounded-xl border border-line bg-surface outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
            tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
          }`}
          style={{
            backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
          }}
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
          >
            <ArrowsLayer
              shapes={shown}
              selectedId={selectedId}
              draft={draft}
              onPress={pointer.onShapeDown}
            />
            {shown.map((shape) =>
              shape.kind === 'arrow' ? null : (
                <ShapeView
                  key={shape.id}
                  shape={shape}
                  selected={shape.id === selectedId}
                  editing={shape.id === editingId}
                  justPlaced={shape.id === placedId}
                  onPress={pointer.onShapeDown}
                  onResize={pointer.onResizeDown}
                  onEdit={(s) => {
                    setSelectedId(s.id);
                    setEditingId(s.id);
                  }}
                  onWrite={(s, text) => update(s.id, { text: withText(s, text).text })}
                  onDoneWriting={() => {
                    setEditingId(null);
                    boardRef.current?.focus({ preventScroll: true });
                  }}
                />
              ),
            )}
          </div>
          <LivePointers collaborators={collaborators} me={me} view={view} />
          {connected && shapes.length === 0 ? (
            <p className="pointer-events-none absolute inset-0 m-auto h-fit max-w-xs text-center text-sm text-faint">
              {t('whiteboard.empty')}
            </p>
          ) : null}
        </div>
        <div className="pointer-events-none absolute top-3 left-3 right-3 flex">
          <Toolbar
            tool={tool}
            onTool={setTool}
            colour={colour}
            onColour={chooseColour}
            canDelete={selected !== null}
            onDelete={remove}
          />
        </div>
        <div className="pointer-events-none absolute right-3 bottom-3">
          <ZoomControls
            zoom={view.zoom}
            onZoom={(factor) => setView((v) => zoomedAt(v, factor, middle()))}
            onFit={fit}
          />
        </div>
        <p className="sr-only" aria-live="polite">
          {summary}
        </p>
      </div>
    </section>
  );
}
