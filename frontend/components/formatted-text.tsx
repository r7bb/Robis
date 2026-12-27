'use client';

import { Fragment, type MouseEvent, type ReactNode, useMemo } from 'react';
import { type Inline, plainText } from '../features/documents/inline-marks.ts';
import { hiddenHost, isExternal } from '../features/documents/safe-href.ts';
import { type MessageBlock, messageMarks } from '../lib/message-marks.ts';
import { BareLink } from './linked-text.tsx';

/**
 * What someone wrote (a message, a comment) with its light formatting
 * drawn: bold, italic, code and links inside a line, and fenced code,
 * quotes and lists as blocks (`message-marks.ts`). The plain words between
 * marks go to `renderWords`, which marks @names and decision keys; issue
 * keys go to `renderIssue`. Inside a link's words nothing else is a link:
 * a key or a handle there is part of what it says. Text is always React
 * text, never markup, and a link only gets an address the reader passed.
 * A message with no blocks draws exactly as plain words did: lines kept
 * by the `whitespace-pre-wrap` around it.
 */
type Props = {
  text: string;
  /** The workspace's board keys, so RB-142 is read as an issue. */
  prefixes?: ReadonlySet<string>;
  /** False where only words fit (inside a `<p>`): lists, quotes and code stay as typed. */
  blocks?: boolean;
  renderWords: (words: string) => ReactNode;
  renderIssue?: (key: string) => ReactNode;
};

type Draw = {
  words: (words: string) => ReactNode;
  issue?: (key: string) => ReactNode;
  addressesBefore: ReadonlyMap<number, number>;
};

const LINK_CLASS =
  'break-words rounded text-accent-soft underline decoration-accent-soft/40 underline-offset-2 transition-colors hover:decoration-accent-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const CODE_CLASS = 'rounded bg-content/10 px-1 py-0.5 font-mono text-[0.88em]';

export function FormattedText({ text, prefixes, blocks = true, renderWords, renderIssue }: Props) {
  const marks = useMemo(() => messageMarks(text, { prefixes, blocks }), [text, prefixes, blocks]);
  const draw: Draw = {
    words: renderWords,
    issue: renderIssue,
    addressesBefore: marks.addressesBefore,
  };
  const plain = marks.blocks.every((block) => block.kind === 'lines');
  return (
    <>
      {marks.blocks.map((block, index) =>
        plain && block.kind === 'lines' ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: blocks are laid out afresh from the text each time
          <Fragment key={index}>{lines(block.lines, draw)}</Fragment>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: as above
          <BlockView key={index} block={block} draw={draw} />
        ),
      )}
    </>
  );
}

function BlockView({ block, draw }: { block: MessageBlock; draw: Draw }) {
  switch (block.kind) {
    case 'lines':
      return <div>{lines(block.lines, draw)}</div>;
    case 'quote':
      return (
        <blockquote className="my-1 border-l-2 border-line pl-2.5 text-muted">
          {lines(block.lines, draw)}
        </blockquote>
      );
    case 'list': {
      const items = block.items.map((item, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: items are laid out afresh from the text each time
        <li key={index}>{inline(item, draw)}</li>
      ));
      return block.ordered ? (
        <ol start={block.start} className="my-1 list-decimal pl-5 marker:text-muted">
          {items}
        </ol>
      ) : (
        <ul className="my-1 list-disc pl-5 marker:text-muted">{items}</ul>
      );
    }
    case 'code':
      return (
        // Scrolls sideways inside the bubble rather than widening it.
        <pre className="my-1 max-w-full overflow-x-auto whitespace-pre rounded-md border border-line/70 bg-surface px-2.5 py-1.5 font-mono text-[0.85em] leading-relaxed">
          <code>{block.text}</code>
        </pre>
      );
  }
}

/** Lines written one under another stay so: the break is the `\n` itself, kept by pre-wrap. */
function lines(rows: readonly Inline[][], draw: Draw): ReactNode[] {
  return rows.map((row, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: the lines are laid out afresh from the text each time
    <Fragment key={index}>
      {index > 0 ? '\n' : null}
      {inline(row, draw)}
    </Fragment>
  ));
}

function inline(pieces: readonly Inline[], draw: Draw): ReactNode[] {
  return pieces.map((piece) => <InlineView key={piece.from} piece={piece} draw={draw} />);
}

function InlineView({ piece, draw }: { piece: Inline; draw: Draw }) {
  switch (piece.kind) {
    case 'text':
      return draw.words(piece.text);
    case 'strong':
      return <strong className="font-semibold">{inline(piece.children, draw)}</strong>;
    case 'em':
      return <em>{inline(piece.children, draw)}</em>;
    case 'code':
      return <code className={CODE_CLASS}>{piece.text}</code>;
    case 'issue':
      return draw.issue ? draw.issue(piece.key) : piece.key;
    case 'url':
      return piece.href === null ? (
        piece.url
      ) : (
        <BareLink
          href={piece.href}
          text={piece.url}
          linksBefore={draw.addressesBefore.get(piece.from) ?? 0}
        />
      );
    case 'link':
      return piece.href === null ? (
        plainText(piece.children)
      ) : (
        <LabelledLink href={piece.href} words={plainText(piece.children)}>
          {label(piece.children)}
        </LabelledLink>
      );
  }
}

/** A link's words: marks drawn, but nothing in them a link or a name of its own. */
function label(pieces: readonly Inline[]): ReactNode[] {
  return pieces.map((piece) => {
    switch (piece.kind) {
      case 'strong':
        return (
          <strong key={piece.from} className="font-semibold">
            {label(piece.children)}
          </strong>
        );
      case 'em':
        return <em key={piece.from}>{label(piece.children)}</em>;
      case 'code':
        return (
          <code key={piece.from} className={CODE_CLASS}>
            {piece.text}
          </code>
        );
      default:
        return <Fragment key={piece.from}>{plainText([piece])}</Fragment>;
    }
  });
}

const keepClickToLink = (event: MouseEvent) => event.stopPropagation();

/**
 * A link with words of its own. One that leaves Robis opens in a new tab,
 * `nofollow ugc` because people wrote it, `noopener noreferrer` so the
 * page cannot reach back. Words that show another site's address are
 * followed by the site it really goes to.
 */
function LabelledLink({
  href,
  words,
  children,
}: {
  href: string;
  words: string;
  children: ReactNode;
}) {
  const realSite = hiddenHost(words, href);
  return (
    <>
      <a
        href={href}
        {...(isExternal(href) ? { target: '_blank', rel: 'noopener noreferrer nofollow ugc' } : {})}
        onClick={keepClickToLink}
        className={LINK_CLASS}
      >
        {children}
      </a>
      {realSite === null ? null : <span className="text-faint"> ({realSite})</span>}
    </>
  );
}
