/**
 * Putting a saved reply into a box where the caret is: kept apart from the
 * words around it by a space, so it never runs into them, and the caret
 * left just after it, ready to go on.
 */
export function insertReply(
  text: string,
  caret: number,
  words: string,
): { text: string; caret: number } {
  const at = Math.max(0, Math.min(caret, text.length));
  const before = text.slice(0, at);
  const after = text.slice(at);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after && !/^\s/.test(after) ? ' ' : '';
  const inserted = `${lead}${words}${trail}`;
  return { text: before + inserted + after, caret: at + lead.length + words.length };
}
