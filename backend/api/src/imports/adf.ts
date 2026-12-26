/**
 * Jira's rich text (the Atlassian Document Format: a tree of nodes) as
 * plain text, for a description or a comment brought over from Jira.
 * Paragraphs and headings become lines with a blank line between them,
 * lists keep a dash or a number before each item, a table reads a row a
 * line, and mentions, dates, emoji and links keep the words they show.
 * Pictures and files are left out. Pure, and never throws: a node it does
 * not know gives its text, or nothing.
 */

type Node = { type?: unknown; text?: unknown; attrs?: unknown; content?: unknown; marks?: unknown };

/** Deeper than any real document; past it, nodes are not read, so a crafted one cannot run away. */
const DEPTH_MAX = 40;
const INDENT = '  ';

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null;
const childrenOf = (node: Node): Node[] =>
  Array.isArray(node.content) ? node.content.filter(isNode) : [];
const attr = (node: Node, name: string): unknown =>
  isNode(node.attrs) ? (node.attrs as Record<string, unknown>)[name] : undefined;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** A link's address, when a text node carries one that its words do not already say. */
function linkOf(node: Node): string {
  if (!Array.isArray(node.marks)) return '';
  for (const mark of node.marks) {
    if (!isNode(mark) || mark.type !== 'link') continue;
    const href = text(attr(mark, 'href'));
    if (href && href !== text(node.text)) return ` (${href})`;
  }
  return '';
}

function dateText(node: Node): string {
  const stamp = Number(attr(node, 'timestamp'));
  return Number.isFinite(stamp) ? new Date(stamp).toISOString().slice(0, 10) : '';
}

/** What an inline node shows. */
function inline(node: Node, depth: number): string {
  switch (node.type) {
    case 'text':
      return text(node.text) + linkOf(node);
    case 'hardBreak':
      return '\n';
    case 'mention':
      return text(attr(node, 'text'));
    case 'emoji':
      return text(attr(node, 'text')) || text(attr(node, 'shortName'));
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard':
      return text(attr(node, 'url'));
    case 'date':
      return dateText(node);
    case 'status':
      return text(attr(node, 'text'));
    default:
      return inlines(childrenOf(node), depth + 1);
  }
}

function inlines(nodes: Node[], depth: number): string {
  if (depth > DEPTH_MAX) return '';
  return nodes.map((node) => inline(node, depth)).join('');
}

/** A list's items, each marked, nested lists indented below their item. */
function list(node: Node, depth: number, ordered: boolean): string {
  const start = Number(attr(node, 'order'));
  const first = Number.isInteger(start) && start > 0 ? start : 1;
  return childrenOf(node)
    .map((item, i) => {
      const mark = ordered ? `${first + i}. ` : '- ';
      const body = blocks(childrenOf(item), depth + 1, '\n');
      const [head = '', ...rest] = body.split('\n');
      return [mark + head, ...rest.map((line) => (line ? INDENT + line : line))].join('\n');
    })
    .join('\n');
}

function table(node: Node, depth: number): string {
  return childrenOf(node)
    .map((row) =>
      childrenOf(row)
        .map((cell) =>
          blocks(childrenOf(cell), depth + 2, ' ')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .join(' | '),
    )
    .join('\n');
}

/** What a block node reads as, without the blank lines around it. */
function block(node: Node, depth: number): string {
  switch (node.type) {
    case 'paragraph':
    case 'heading':
      return inlines(childrenOf(node), depth + 1);
    case 'bulletList':
      return list(node, depth, false);
    case 'orderedList':
      return list(node, depth, true);
    case 'taskList':
    case 'decisionList':
      return childrenOf(node)
        .map((item) => `- ${inlines(childrenOf(item), depth + 2)}`)
        .join('\n');
    case 'codeBlock':
      return childrenOf(node)
        .map((child) => text(child.text))
        .join('');
    case 'blockquote':
      return blocks(childrenOf(node), depth + 1, '\n\n')
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    case 'rule':
      return '---';
    case 'table':
      return table(node, depth);
    case 'media':
    case 'mediaSingle':
    case 'mediaGroup':
    case 'mediaInline':
      return '';
    case 'expand':
    case 'nestedExpand': {
      const title = text(attr(node, 'title'));
      const body = blocks(childrenOf(node), depth + 1, '\n\n');
      return title ? `${title}\n${body}` : body;
    }
    case 'text':
    case 'hardBreak':
    case 'mention':
    case 'emoji':
    case 'inlineCard':
    case 'date':
    case 'status':
      return inline(node, depth);
    default:
      return blocks(childrenOf(node), depth + 1, '\n\n');
  }
}

function blocks(nodes: Node[], depth: number, between: string): string {
  if (depth > DEPTH_MAX) return '';
  return nodes
    .map((node) => block(node, depth))
    .filter((part) => part.trim() !== '')
    .join(between);
}

/** A document as plain text; a plain string is kept as it is, anything else is none. */
export function adfToText(doc: unknown): string {
  if (typeof doc === 'string') return doc.trim();
  if (!isNode(doc)) return '';
  const out = doc.type === 'doc' ? blocks(childrenOf(doc), 0, '\n\n') : block(doc, 0);
  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
