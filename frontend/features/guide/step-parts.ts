/**
 * A guide's step, split so the page can set what the reader presses as a
 * key and what they type as typed text. The words are never changed: the
 * parts joined back together are the step exactly as written.
 */

export type StepPart = { kind: 'text' | 'key' | 'typed'; text: string };

/**
 * A button named after "press" (Press Create, press Add issue), anything in
 * double quotes, an @name, and an issue key such as REL-104.
 */
const MARKED =
  /(?<=\b[Pp]ress )[A-Z][a-z]+(?: [a-z]+)?(?=[.,]|$| and\b)|"[^"\n]+"|@[\w-]+|\b[A-Z]{2,}-\d+\b/g;

export function stepParts(step: string): StepPart[] {
  const parts: StepPart[] = [];
  let from = 0;
  for (const match of step.matchAll(MARKED)) {
    const at = match.index ?? 0;
    if (at > from) parts.push({ kind: 'text', text: step.slice(from, at) });
    const text = match[0];
    parts.push({ kind: /^[A-Z][a-z]/.test(text) ? 'key' : 'typed', text });
    from = at + text.length;
  }
  if (from < step.length) parts.push({ kind: 'text', text: step.slice(from) });
  return parts;
}
