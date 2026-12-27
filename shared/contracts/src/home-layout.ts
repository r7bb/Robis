/**
 * The cards on the signed-in home, and each person's own arrangement of
 * them: which show, in what order. Kept with the account, so the home looks
 * the same on every device. A saved arrangement is read leniently: a card
 * since removed is dropped, and a card added since appears, in its usual
 * place, until the person hides it.
 */

/** Every card the home can show, in the order a new account sees them. */
export const HOME_WIDGETS = [
  'catch-up',
  'assigned',
  'your-day',
  'mentions',
  'meetings',
  'boards',
  'decisions',
] as const;

export type HomeWidget = (typeof HOME_WIDGETS)[number];

/** One card in a person's home: which, and whether it shows. */
export type HomeLayoutEntry = { id: HomeWidget; shown: boolean };

export type HomeLayout = readonly HomeLayoutEntry[];

/** The longest id a stored arrangement is read with; anything longer is not a card. */
export const HOME_WIDGET_ID_MAX = 40;

const KNOWN: ReadonlySet<string> = new Set(HOME_WIDGETS);

export function isHomeWidget(id: unknown): id is HomeWidget {
  return typeof id === 'string' && KNOWN.has(id);
}

/** The home a new account sees: every card, in the usual order. */
export function defaultHomeLayout(): HomeLayout {
  return HOME_WIDGETS.map((id) => ({ id, shown: true }));
}

/**
 * A stored arrangement as far as it can be trusted: known cards only, each
 * once, each with a yes or no. Anything that is not a list is no
 * arrangement at all (null), which reads as the default.
 */
export function readHomeLayout(raw: unknown): HomeLayoutEntry[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const kept: HomeLayoutEntry[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const { id, shown } = item as { id?: unknown; shown?: unknown };
    if (!isHomeWidget(id) || typeof shown !== 'boolean' || seen.has(id)) continue;
    seen.add(id);
    kept.push({ id, shown });
  }
  return kept;
}

/**
 * The arrangement the home shows: what was saved, less any card that no
 * longer exists, plus every card it does not mention yet, shown, placed
 * after the card it follows by default (or first, when none of those is in
 * the list). Nothing saved is the default.
 */
export function mergeHomeLayout(
  saved: readonly { id: string; shown: boolean }[] | null,
): HomeLayout {
  const kept = readHomeLayout(saved);
  if (!kept) return defaultHomeLayout();
  const merged = [...kept];
  HOME_WIDGETS.forEach((id, index) => {
    if (merged.some((entry) => entry.id === id)) return;
    const before: readonly string[] = HOME_WIDGETS.slice(0, index);
    merged.splice(lastIndexIn(merged, before) + 1, 0, { id, shown: true });
  });
  return merged;
}

/** Where the last of these cards is in the list, or -1 when none is. */
function lastIndexIn(layout: HomeLayout, ids: readonly string[]): number {
  for (let at = layout.length - 1; at >= 0; at--) {
    if (ids.includes(layout[at]!.id)) return at;
  }
  return -1;
}

/** The cards that show, in order. */
export function shownWidgets(layout: HomeLayout): HomeWidget[] {
  return layout.filter((entry) => entry.shown).map((entry) => entry.id);
}

/** The same arrangement with one card moved to `index`, held within the list. */
export function moveWidgetTo(layout: HomeLayout, id: HomeWidget, index: number): HomeLayout {
  const from = layout.findIndex((entry) => entry.id === id);
  if (from === -1) return layout;
  const to = Math.max(0, Math.min(layout.length - 1, index));
  if (to === from) return layout;
  const rest = layout.filter((entry) => entry.id !== id);
  return [...rest.slice(0, to), layout[from]!, ...rest.slice(to)];
}

/** One step up (-1) or down (1); at either end, no change. */
export function moveWidget(layout: HomeLayout, id: HomeWidget, step: -1 | 1): HomeLayout {
  const from = layout.findIndex((entry) => entry.id === id);
  if (from === -1) return layout;
  return moveWidgetTo(layout, id, from + step);
}

/** The same arrangement with one card shown or hidden. */
export function showWidget(layout: HomeLayout, id: HomeWidget, shown: boolean): HomeLayout {
  return layout.map((entry) => (entry.id === id ? { id, shown } : entry));
}

/** Whether an arrangement is the default one, so Reset has nothing to do. */
export function isDefaultHomeLayout(layout: HomeLayout): boolean {
  const usual = defaultHomeLayout();
  return (
    layout.length === usual.length &&
    layout.every((entry, index) => entry.id === usual[index]!.id && entry.shown)
  );
}
