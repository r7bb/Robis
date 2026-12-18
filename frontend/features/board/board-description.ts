/**
 * A board's description as an editor leaves it: trimmed, and empty means
 * none. Undefined when nothing changed, so a Save with no change sends
 * nothing.
 */
export function descriptionChange(
  current: string | null | undefined,
  typed: string,
): string | null | undefined {
  const next = typed.trim() || null;
  return next === (current?.trim() || null) ? undefined : next;
}

/** Keys that save a description from its box: Ctrl or Cmd with Enter. */
export function isSaveKey(event: { key: string; ctrlKey: boolean; metaKey: boolean }) {
  return event.key === 'Enter' && (event.ctrlKey || event.metaKey);
}
