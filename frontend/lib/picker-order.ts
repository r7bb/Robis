/**
 * The order of a multi-choice picker (an issue's labels). Ticked choices
 * come first, but only as the picker opens: ticking or unticking one while
 * it is open leaves every row where it was, so the row under the pointer
 * is never pulled away. No React here.
 */

/** The ids in the order to show them, decided once as the picker opens: ticked first, each part kept as it was. */
export function orderOnOpen(ids: readonly string[], ticked: readonly string[]): string[] {
  const on = new Set(ticked);
  return [...ids.filter((id) => on.has(id)), ...ids.filter((id) => !on.has(id))];
}

/**
 * The ids to show now: the order decided on opening, then any that arrived
 * since (a label made while it was open) at the end, without any that have
 * gone.
 */
export function keepOrder(opened: readonly string[], ids: readonly string[]): string[] {
  const here = new Set(ids);
  const seen = new Set(opened);
  return [...opened.filter((id) => here.has(id)), ...ids.filter((id) => !seen.has(id))];
}

/** Whether a name answers a filter: every word typed, anywhere in it, in any case. */
export function nameMatches(name: string, filter: string): boolean {
  const wanted = filter.toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const said = name.toLocaleLowerCase();
  return wanted.every((word) => said.includes(word));
}
