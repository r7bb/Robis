/**
 * The name a printed pack carries on each sheet: the reader's own name, or
 * their @username when they have set none. Null until they are known, and
 * then no line is printed rather than a wrong one.
 */
export function printedForName(
  user: { name: string; username: string } | undefined,
): string | null {
  if (!user) return null;
  return user.name.trim() || `@${user.username}`;
}

/** A control character: below a space, or DEL. */
function isControl(char: string): boolean {
  const code = char.charCodeAt(0);
  return code < 0x20 || code === 0x7f;
}

/**
 * Text as a CSS string, for the page margin's `content`: quotes and
 * backslashes escaped, line breaks and other control characters made
 * spaces, so a name can only ever print as itself.
 */
export function cssString(text: string): string {
  const escaped = Array.from(text, (char) => {
    if (isControl(char)) return ' ';
    if (char === '\\' || char === '"') return `\\${char}`;
    return char;
  }).join('');
  return `"${escaped}"`;
}
