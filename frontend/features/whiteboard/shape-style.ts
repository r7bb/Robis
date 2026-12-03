import type { Colour, ShapeKind } from './whiteboard-model.ts';

/**
 * How each colour looks, written out in full so the stylesheet keeps
 * every class. A note is paper: a soft fill with dark ink in both themes.
 * A box or an oval is an outline with a tint, its words in the theme's ink.
 */
const NOTE: Record<Colour, string> = {
  yellow: 'bg-amber-200 text-zinc-900',
  pink: 'bg-pink-200 text-zinc-900',
  blue: 'bg-sky-200 text-zinc-900',
  green: 'bg-emerald-200 text-zinc-900',
  purple: 'bg-violet-200 text-zinc-900',
  grey: 'bg-zinc-200 text-zinc-900',
};

const OUTLINE: Record<Colour, string> = {
  yellow: 'border-amber-400 bg-amber-400/10',
  pink: 'border-pink-400 bg-pink-400/10',
  blue: 'border-sky-400 bg-sky-400/10',
  green: 'border-emerald-400 bg-emerald-400/10',
  purple: 'border-violet-400 bg-violet-400/10',
  grey: 'border-zinc-400 bg-zinc-400/10',
};

/** The swatch in the toolbar, and an arrow's stroke. */
export const SWATCH: Record<Colour, string> = {
  yellow: 'bg-amber-300',
  pink: 'bg-pink-300',
  blue: 'bg-sky-300',
  green: 'bg-emerald-300',
  purple: 'bg-violet-300',
  grey: 'bg-zinc-400',
};

/** An arrow's colour: its line and head are drawn in the current colour. */
export const INK: Record<Colour, string> = {
  yellow: 'text-amber-400',
  pink: 'text-pink-400',
  blue: 'text-sky-400',
  green: 'text-emerald-400',
  purple: 'text-violet-400',
  grey: 'text-zinc-400',
};

export const COLOUR_NAMES: Record<Colour, string> = {
  yellow: 'Yellow',
  pink: 'Pink',
  blue: 'Blue',
  green: 'Green',
  purple: 'Purple',
  grey: 'Grey',
};

export const KIND_NAMES: Record<ShapeKind, string> = {
  note: 'Note',
  rect: 'Box',
  ellipse: 'Oval',
  text: 'Text',
  arrow: 'Arrow',
};

export function shapeClasses(kind: ShapeKind, colour: Colour): string {
  switch (kind) {
    case 'note':
      return `${NOTE[colour]} rounded-md shadow-[0_6px_16px_-6px_rgb(0_0_0/0.45)]`;
    case 'rect':
      return `${OUTLINE[colour]} rounded-lg border-2 text-content`;
    case 'ellipse':
      return `${OUTLINE[colour]} rounded-[50%] border-2 text-content`;
    default:
      return 'text-content';
  }
}
