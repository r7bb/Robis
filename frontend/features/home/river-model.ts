/**
 * The plain parts of the activity river's interaction, kept apart from
 * React so they can be tested: the band under the pointer, stepping
 * through the days by keyboard, and which workspaces are shown.
 */
import type { Stacked } from './hero-scene.ts';

/** The least room above the busiest day, in pixels: enough for its label. */
const CREST_MIN = 28;
/** The share of the height left above the busiest day, so peaks never meet the top. */
const CREST_SHARE = 0.3;

/**
 * Room left above the busiest day: about three tenths of the height, so
 * the busiest day reaches seven tenths and its crest, its outline and the
 * label on it stay clear of the top however tall the river is drawn.
 */
export function crestRoom(height: number): number {
  return Math.max(CREST_MIN, Math.round(height * CREST_SHARE));
}

/** The day with the most changes, the latest of any as busy; none for a quiet fortnight. */
export function busiestDay(totals: readonly number[]): { day: number; total: number } | null {
  let best: { day: number; total: number } | null = null;
  totals.forEach((total, day) => {
    if (total > 0 && (!best || total >= best.total)) best = { day, total };
  });
  return best;
}

/** The band whose stretch of that day holds the value; none above them all. */
export function bandAt(stacked: readonly Stacked[], day: number, value: number): string | null {
  const band = stacked.find(
    (s) => s.lower[day] !== undefined && value >= s.lower[day]! && value < s.upper[day]!,
  );
  return band?.id ?? null;
}

/**
 * The day an arrow, Home or End moves to, stopping at either end; from no
 * day yet, a step starts at today. Undefined for any other key.
 */
export function dayAfterKey(day: number | null, key: string, days: number): number | undefined {
  const last = days - 1;
  const from = day ?? last + (key === 'ArrowRight' ? -1 : 1);
  if (key === 'ArrowLeft') return Math.max(0, from - 1);
  if (key === 'ArrowRight') return Math.min(last, from + 1);
  if (key === 'Home') return 0;
  if (key === 'End') return last;
  return undefined;
}

/**
 * A new set with the workspace hidden or shown again, the old one left as
 * it was. The last one showing stays, so the river is never empty.
 */
export function toggleShown(
  hidden: ReadonlySet<string>,
  id: string,
  total: number,
): ReadonlySet<string> {
  if (hidden.has(id)) return new Set([...hidden].filter((h) => h !== id));
  if (hidden.size >= total - 1) return hidden;
  return new Set([...hidden, id]);
}

/** What the river shows by keyboard: the day under the cursor, the pinned day, and whether keys moved it. */
export type RiverKeyState = { hovered: number | null; pinned: number | null; byKeys: boolean };

/**
 * What a key does to the river: arrows, Home and End move the day shown,
 * Enter pins it (today if none is shown) or lets go of the pin, Escape lets
 * go of both. Null for any other key, and for Enter on a quiet fortnight.
 */
export function riverKey(
  key: string,
  now: { hovered: number | null; pinned: number | null; days: number; quiet: boolean },
): RiverKeyState | null {
  if (key === 'Escape') return { hovered: null, pinned: null, byKeys: false };
  if (key === 'Enter') {
    if (now.quiet) return null;
    if (now.pinned !== null) return { hovered: now.hovered, pinned: null, byKeys: true };
    const day = now.hovered ?? now.days - 1;
    return { hovered: day, pinned: day, byKeys: true };
  }
  const next = dayAfterKey(now.hovered, key, now.days);
  if (next === undefined) return null;
  return { hovered: next, pinned: now.pinned, byKeys: true };
}

/** Each workspace's last `days` days, ending today; new series, the given ones left as they were. */
export function lastDays<T extends { values: readonly number[] }>(
  series: readonly T[],
  days: number,
): T[] {
  return series.map((s) => ({ ...s, values: s.values.slice(-days) }));
}

/**
 * The bands' colours: the colour family's mark tones (cobalt for sky, then
 * coral, sage, amber, lilac and lime), in a fixed order led by cobalt, so
 * the river speaks the same colours as the tinted blocks around it. Checked
 * with the data-viz palette validator on dark and light surfaces: lightness
 * band, chroma floor, neighbour separation for red or green colour
 * blindness, and the normal-vision floor all pass; amber and lime sit under
 * 3:1 on a light surface, which the legend's direct labels relieve. Theme
 * accents are not used: two workspaces can share a theme, and several theme
 * colours are too close to tell apart as neighbouring bands. As `r g b`.
 */
export const RIVER_COLOURS: readonly string[] = [
  '37 99 235',
  '231 102 36',
  '0 168 136',
  '210 142 5',
  '155 108 242',
  '111 174 16',
];

/**
 * New series, each coloured by its place in the river (the first six
 * workspaces), so a colour stays with its workspace when another is hidden.
 */
export function riverColours<T extends { accent: string }>(series: readonly T[]): T[] {
  return series.map((s, i) => ({ ...s, accent: RIVER_COLOURS[i % RIVER_COLOURS.length]! }));
}
