/**
 * Command-Enter on a Mac, Control-Enter elsewhere: the way to send what is
 * written in a box where Enter alone starts a new line (a comment, a post).
 * Not while a character is being composed (an input method's Enter picks
 * the character). No React here.
 */
export function isSubmitKey(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  isComposing?: boolean;
}): boolean {
  return event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing;
}
