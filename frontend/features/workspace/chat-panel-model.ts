/**
 * The chat panel's rules, with no React: where it opens by itself, how
 * wide it starts, and how a choice kept on this device is read back.
 *
 * The panel opens by itself only where the conversation is the point: a
 * board and an issue. Everywhere else it starts shut. Whatever a person
 * chose last time, here or elsewhere, wins over either.
 */

/** Where the panel is: beside the work (a board, an issue), or beside any other page. */
export type ChatPlace = 'work' | 'other';

/**
 * What this device keeps: the open or shut chosen for each kind of place,
 * none until a person chooses, and a width only once it has been dragged.
 */
export type KeptChatPanel = {
  work: boolean | null;
  other: boolean | null;
  width: number | null;
};

export const NOTHING_KEPT: KeptChatPanel = { work: null, other: null, width: null };

/** Below this window width the panel starts narrow; from it, wide. */
const WIDE_WINDOW = 1600;
const NARROW_WIDTH = 360;
export const WIDE_WIDTH = 480;

/** The version of what is kept; anything without it was saved before choices were kept apart. */
const VERSION = 2;
/** Widths earlier versions saved without anyone dragging: never a choice. */
const EARLIER_DEFAULT_WIDTHS: ReadonlySet<number> = new Set([360, 432, 480]);

/** The width the panel starts at in a window this wide, before anyone drags it. */
export function defaultChatWidth(viewport: number): number {
  return viewport >= WIDE_WINDOW ? WIDE_WIDTH : NARROW_WIDTH;
}

/** A board (or the workspace's own address, which opens one) or an issue: the work. */
export function chatPlace(pathname: string, workspaceId: string): ChatPlace {
  const root = `/workspaces/${workspaceId}`;
  if (pathname === root) return 'work';
  return pathname.startsWith(`${root}/projects/`) || pathname.startsWith(`${root}/issues/`)
    ? 'work'
    : 'other';
}

/** Whether the panel is open in a place: as chosen there, else open beside the work only. */
export function chatOpenIn(kept: KeptChatPanel, place: ChatPlace): boolean {
  return kept[place] ?? place === 'work';
}

const flag = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null);
const size = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;

/**
 * What was kept, read leniently. An entry from before version 2 held one
 * open or shut, written on every visit whether chosen or not: only a shut
 * panel was surely chosen (the old default was open), so that one is
 * kept for every place; an open one reads as no choice. Its width counts
 * only when it was not one of the old defaults.
 */
export function readKeptChatPanel(raw: string | null): KeptChatPanel {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? 'null');
  } catch {
    return NOTHING_KEPT;
  }
  if (!parsed || typeof parsed !== 'object') return NOTHING_KEPT;
  const entry = parsed as Record<string, unknown>;
  if (entry.v === VERSION) {
    return { work: flag(entry.work), other: flag(entry.other), width: size(entry.width) };
  }
  const shut = entry.open === false ? false : null;
  const width = size(entry.width);
  return {
    work: shut,
    other: shut,
    width: width !== null && !EARLIER_DEFAULT_WIDTHS.has(width) ? width : null,
  };
}

/** What to write back. */
export function writeKeptChatPanel(kept: KeptChatPanel): string {
  return JSON.stringify({ v: VERSION, ...kept });
}

/** The same, with the choice for one place made. */
export function chooseIn(kept: KeptChatPanel, place: ChatPlace, open: boolean): KeptChatPanel {
  return { ...kept, [place]: open };
}
