/**
 * What a press on the whiteboard does, and the letter that picks it. Each
 * is named by the message key `whiteboard.tool.<id>`.
 */
export const TOOLS = [
  { id: 'select', key: 'v' },
  { id: 'note', key: 'n' },
  { id: 'rect', key: 'r' },
  { id: 'ellipse', key: 'o' },
  { id: 'text', key: 't' },
  { id: 'arrow', key: 'a' },
] as const;
export type Tool = (typeof TOOLS)[number]['id'];
