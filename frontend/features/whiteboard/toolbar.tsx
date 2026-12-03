'use client';

import { segmentedStyle } from '../../lib/segmented.ts';
import { COLOUR_NAMES, SWATCH } from './shape-style.ts';
import { TOOLS, type Tool } from './tools.ts';
import { COLOURS, type Colour } from './whiteboard-model.ts';

const FLOAT =
  'rounded-xl border border-line bg-raised/95 shadow-[0_8px_24px_-12px_rgb(0_0_0/0.5)] backdrop-blur';
const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** What a press on the board does next, the colour it uses, and taking a shape away. */
export function Toolbar({
  tool,
  onTool,
  colour,
  onColour,
  canDelete,
  onDelete,
}: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  colour: Colour;
  onColour: (colour: Colour) => void;
  canDelete: boolean;
  onDelete: () => void;
}) {
  return (
    <div className={`${FLOAT} pointer-events-auto flex flex-wrap items-center gap-2 p-1.5`}>
      <div
        role="toolbar"
        aria-label="Tools"
        className="segmented grid grid-cols-6 gap-1 rounded-lg p-1"
        style={segmentedStyle(
          TOOLS.length,
          TOOLS.findIndex((t) => t.id === tool),
          { pill: 'surface' },
        )}
      >
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tool === t.id}
            aria-keyshortcuts={t.key}
            title={`${t.label} (${t.key.toUpperCase()})`}
            onClick={() => onTool(t.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${RING} ${
              tool === t.id ? 'text-content' : 'text-muted hover:text-content'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <fieldset className="flex items-center gap-1 px-1">
        <legend className="sr-only">Colour</legend>
        {COLOURS.map((c) => (
          <label
            key={c}
            title={COLOUR_NAMES[c]}
            className={`h-5 w-5 cursor-pointer rounded-full ${SWATCH[c]} transition-transform has-[:checked]:scale-110 has-[:checked]:ring-2 has-[:checked]:ring-content has-[:checked]:ring-offset-2 has-[:checked]:ring-offset-raised has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent-soft`}
          >
            <input
              type="radio"
              name="whiteboard-colour"
              value={c}
              checked={colour === c}
              onChange={() => onColour(c)}
              aria-label={COLOUR_NAMES[c]}
              className="sr-only"
            />
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        disabled={!canDelete}
        onClick={onDelete}
        aria-keyshortcuts="Delete"
        className={`rounded-md px-2.5 py-1 text-xs font-medium text-muted transition-colors hover:text-danger-soft disabled:pointer-events-none disabled:opacity-40 ${RING}`}
      >
        Delete
      </button>
    </div>
  );
}

/** Closer, further, and everything in view. */
export function ZoomControls({
  zoom,
  onZoom,
  onFit,
}: {
  zoom: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
}) {
  const button = `rounded-md px-2 py-1 text-xs font-medium text-muted transition-colors hover:text-content ${RING}`;
  return (
    <div className={`${FLOAT} pointer-events-auto flex items-center gap-0.5 p-1`}>
      <button
        type="button"
        aria-label="Zoom out"
        onClick={() => onZoom(1 / 1.2)}
        className={button}
      >
        −
      </button>
      <span className="w-11 text-center text-xs tabular-nums text-faint" aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>
      <button type="button" aria-label="Zoom in" onClick={() => onZoom(1.2)} className={button}>
        +
      </button>
      <button type="button" onClick={onFit} className={button}>
        Fit
      </button>
    </div>
  );
}
