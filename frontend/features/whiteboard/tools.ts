/** What a press on the whiteboard does, and the letter that picks it. */
export const TOOLS = [
  { id: 'select', label: 'Select', key: 'v' },
  { id: 'note', label: 'Note', key: 'n' },
  { id: 'rect', label: 'Box', key: 'r' },
  { id: 'ellipse', label: 'Oval', key: 'o' },
  { id: 'text', label: 'Text', key: 't' },
  { id: 'arrow', label: 'Arrow', key: 'a' },
] as const;
export type Tool = (typeof TOOLS)[number]['id'];
