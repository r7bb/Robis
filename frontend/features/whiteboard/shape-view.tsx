'use client';

import type { PointerEvent } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { shapeClasses } from './shape-style.ts';
import { MAX_TEXT, type Shape } from './whiteboard-model.ts';

const ALIGN: Record<Shape['kind'], string> = {
  note: 'items-start justify-start p-3 text-left text-sm',
  rect: 'items-center justify-center p-3 text-center text-sm',
  ellipse: 'items-center justify-center px-5 py-3 text-center text-sm',
  text: 'items-start justify-start px-1 text-left text-lg font-semibold',
  arrow: '',
};

/**
 * One shape on the board. Picked up with the pointer, sized from its
 * corner when chosen, written on in place. Keyboard use goes through the
 * board around it (whiteboard.tsx), so the shape itself is drawn, not
 * focused; screen readers hear the board's words from its live summary.
 */
export function ShapeView({
  shape,
  selected,
  editing,
  justPlaced,
  onPress,
  onResize,
  onEdit,
  onWrite,
  onDoneWriting,
}: {
  shape: Shape;
  selected: boolean;
  editing: boolean;
  justPlaced: boolean;
  onPress: (event: PointerEvent, shape: Shape) => void;
  onResize: (event: PointerEvent, shape: Shape) => void;
  onEdit: (shape: Shape) => void;
  onWrite: (shape: Shape, text: string) => void;
  onDoneWriting: () => void;
}) {
  const { t } = useT();
  return (
    <div
      aria-hidden="true"
      data-shape-id={shape.id}
      data-placed={justPlaced ? '' : undefined}
      onPointerDown={(event) => onPress(event, shape)}
      onDoubleClick={() => onEdit(shape)}
      className={`whiteboard-shape absolute flex select-none overflow-hidden break-words ${shapeClasses(
        shape.kind,
        shape.colour,
      )} ${ALIGN[shape.kind]} ${selected ? 'ring-2 ring-accent ring-offset-2 ring-offset-surface' : ''} ${
        editing ? 'cursor-text' : 'cursor-grab active:cursor-grabbing'
      }`}
      style={{ left: shape.x, top: shape.y, width: shape.w, height: shape.h, zIndex: shape.z }}
    >
      {editing ? (
        <textarea
          // biome-ignore lint/a11y/noAutofocus: opened by the double-click just made, to type into
          autoFocus
          aria-label={t('whiteboard.words')}
          value={shape.text}
          maxLength={MAX_TEXT}
          onChange={(event) => onWrite(shape, event.target.value)}
          onBlur={onDoneWriting}
          onPointerDown={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (
              event.key === 'Escape' ||
              (event.key === 'Enter' && (event.metaKey || event.ctrlKey))
            ) {
              event.currentTarget.blur();
            }
          }}
          className="h-full w-full resize-none bg-transparent text-inherit outline-none [text-align:inherit]"
        />
      ) : (
        <span className="whitespace-pre-wrap">{shape.text}</span>
      )}
      {selected && !editing ? (
        <span
          onPointerDown={(event) => onResize(event, shape)}
          className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize rounded-tl-md bg-accent"
        />
      ) : null}
    </div>
  );
}
