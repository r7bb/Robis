/**
 * The formatting bar's keys, as plain functions: how a shortcut is written
 * on this keyboard, and where the arrows move along the bar. No React here.
 */

/** How a shortcut reads on this keyboard: ⌘B and ⇧⌘8 on a Mac, Ctrl+B and Ctrl+Shift+8 elsewhere. */
export function shortcutText(mod: string, keys: { key: string; shift?: boolean }): string {
  if (mod === '⌘') return `${keys.shift ? '⇧' : ''}⌘${keys.key}`;
  return `${mod}+${keys.shift ? 'Shift+' : ''}${keys.key}`;
}

/** Where the arrow keys, Home and End move along a bar of `count` tools; null for any other key. */
export function roveTo(key: string, at: number, count: number): number | null {
  switch (key) {
    case 'ArrowRight':
      return (at + 1) % count;
    case 'ArrowLeft':
      return (at - 1 + count) % count;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}
