import type { ReactNode } from 'react';
import { type Inline, plainText } from './inline-marks.ts';
import { type Block, blocksOf, type ListItem } from './markdown-blocks.ts';
import { hiddenHost, isExternal } from './safe-href.ts';

/**
 * A document's text as it reads, for every place it is only read: a page
 * shared by link, a version in History, a template, and paper. The same
 * shapes the editor draws (`markdown-blocks.ts`), as plain elements: text
 * is always React text, never markup, and a link only gets an address the
 * parser already passed (`safe-href.ts`). No hooks, so a server page can
 * use it too.
 */
type Props = {
  text: string;
  /** Shown above it already: a first line that only repeats it is left out. */
  title?: string | null;
  /** The workspace's board keys, so RB-142 can be drawn as an issue. */
  prefixes?: ReadonlySet<string>;
  renderIssue?: (key: string) => ReactNode;
  /** `inert` on a page anyone can open: links read as words with their address beside them. */
  links?: 'active' | 'inert';
  /** The level a `#` heading is drawn at, below the page's own headings. */
  headingStart?: 2 | 3;
  /** Smaller words, for a preview inside a panel. */
  compact?: boolean;
  className?: string;
};

type Draw = Pick<Props, 'renderIssue' | 'links'>;

const HEADING_CLASS = {
  1: 'mt-6 text-xl font-semibold tracking-[-0.01em] text-content first:mt-0',
  2: 'mt-5 text-lg font-semibold text-content first:mt-0',
  3: 'mt-4 text-base font-semibold text-content first:mt-0',
} as const;

const LINK_CLASS =
  'rounded text-accent-soft underline decoration-accent-soft/40 underline-offset-2 hover:decoration-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

export function MarkdownView({
  text,
  title = null,
  prefixes,
  renderIssue,
  links = 'active',
  headingStart = 2,
  compact = false,
  className = '',
}: Props) {
  const blocks = blocksOf(text, { title, prefixes });
  const draw: Draw = { renderIssue, links };
  return (
    <div
      data-markdown=""
      className={`min-w-0 break-words text-content ${compact ? 'space-y-2 text-sm leading-6' : 'space-y-3 text-[0.9375rem] leading-7'} ${className}`}
    >
      {blocks.map((block, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: blocks are laid out afresh from the text each time
        <BlockView key={index} block={block} draw={draw} headingStart={headingStart} />
      ))}
    </div>
  );
}

function BlockView({
  block,
  draw,
  headingStart,
}: {
  block: Block;
  draw: Draw;
  headingStart: 2 | 3;
}) {
  switch (block.kind) {
    case 'heading': {
      const Tag = `h${Math.min(block.level + headingStart - 1, 6)}` as 'h2' | 'h3' | 'h4';
      return <Tag className={HEADING_CLASS[block.level]}>{inline(block.inline, draw)}</Tag>;
    }
    case 'paragraph':
      return <p>{lines(block.lines, draw)}</p>;
    case 'quote':
      return (
        <blockquote className="border-l-[3px] border-line pl-3 text-muted">
          {lines(block.lines, draw)}
        </blockquote>
      );
    case 'code':
      return (
        <pre className="overflow-x-auto rounded-lg border border-line/70 bg-surface px-3 py-2 font-mono text-[0.8125rem] leading-6">
          <code>{block.text}</code>
        </pre>
      );
    case 'rule':
      return <hr className="border-line" />;
    case 'list':
      return <ListView block={block} draw={draw} />;
  }
}

function ListView({ block, draw }: { block: Extract<Block, { kind: 'list' }>; draw: Draw }) {
  const items = block.items.map((item, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: items are laid out afresh from the text each time
    <ItemView key={index} item={item} draw={draw} />
  ));
  if (block.ordered) {
    return (
      <ol start={block.start} className="list-decimal space-y-1 pl-6 marker:text-muted">
        {items}
      </ol>
    );
  }
  return <ul className="list-disc space-y-1 pl-6 marker:text-muted">{items}</ul>;
}

function ItemView({ item, draw }: { item: ListItem; draw: Draw }) {
  const indent = item.depth > 0 ? { marginLeft: `${item.depth * 1.25}rem` } : undefined;
  if (item.done === null) return <li style={indent}>{inline(item.inline, draw)}</li>;
  return (
    <li style={indent} className="-ml-6 flex list-none items-start gap-2">
      <input
        type="checkbox"
        checked={item.done}
        disabled
        readOnly
        className="mt-[0.4rem] size-4 shrink-0 accent-[rgb(var(--accent))]"
      />
      <span className={item.done ? 'text-muted line-through decoration-faint' : undefined}>
        {inline(item.inline, draw)}
      </span>
    </li>
  );
}

/** Lines written one under another stay so. */
function lines(rows: readonly Inline[][], draw: Draw): ReactNode[] {
  return rows.flatMap((row, index) =>
    // biome-ignore lint/suspicious/noArrayIndexKey: the lines are laid out afresh from the text each time
    index === 0 ? [inline(row, draw)] : [<br key={`br-${index}`} />, inline(row, draw)],
  );
}

function inline(pieces: readonly Inline[], draw: Draw): ReactNode[] {
  return pieces.map((piece) => <InlineView key={piece.from} piece={piece} draw={draw} />);
}

function InlineView({ piece, draw }: { piece: Inline; draw: Draw }) {
  switch (piece.kind) {
    case 'text':
      return piece.text;
    case 'strong':
      return <strong className="font-semibold">{inline(piece.children, draw)}</strong>;
    case 'em':
      return <em>{inline(piece.children, draw)}</em>;
    case 'code':
      return (
        <code className="rounded bg-surface px-1 py-0.5 font-mono text-[0.88em]">{piece.text}</code>
      );
    case 'issue':
      return draw.renderIssue ? (
        draw.renderIssue(piece.key)
      ) : (
        <span className="font-mono text-[0.9em]">{piece.key}</span>
      );
    case 'url':
      return <LinkTo href={piece.href} label={piece.url} url={piece.url} draw={draw} />;
    case 'link':
      return (
        <LinkTo
          href={piece.href}
          label={inline(piece.children, draw)}
          url={piece.url}
          draw={draw}
          words={plainText(piece.children)}
        />
      );
  }
}

/** A link with a checked address; without one, or on a page anyone can open, its words. */
function LinkTo({
  href,
  label,
  url,
  draw,
  words,
}: {
  href: string | null;
  label: ReactNode;
  url: string;
  draw: Draw;
  /** The link's words as they read, to name the real site when they show another. */
  words?: string;
}) {
  if (href === null) return label;
  if (draw.links === 'inert') {
    return typeof label === 'string' && label === url ? (
      label
    ) : (
      <>
        {label} <span className="text-muted">({url})</span>
      </>
    );
  }
  const external = isExternal(href);
  const realSite = words === undefined ? null : hiddenHost(words, href);
  const link = (
    <a
      href={href}
      className={LINK_CLASS}
      {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow ugc' } : {})}
    >
      {label}
    </a>
  );
  return realSite === null ? (
    link
  ) : (
    <>
      {link} <span className="text-muted">({realSite})</span>
    </>
  );
}
