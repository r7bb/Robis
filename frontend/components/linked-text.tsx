'use client';

import { Fragment, type ReactNode, useContext } from 'react';
import { type LinkPart, splitWebLinks } from '../lib/web-links.ts';
import { OwnLinksContext, type RenderLink } from './own-links-context.ts';

/**
 * Text with each web address in it a link that opens in a new tab. The
 * words between addresses go through `renderText` when given (to mark
 * @names, say), so a handle inside an address is never read as a person.
 * `renderLink`, or the workspace around it, may show an address another way.
 */
export function LinkedText({
  text,
  renderText,
  renderLink,
}: {
  text: string;
  renderText?: (text: string) => ReactNode;
  /** Shows an address its own way; by default, as the workspace around it does. */
  renderLink?: RenderLink;
}) {
  const scoped = useContext(OwnLinksContext);
  const render = renderLink ?? scoped;
  return (
    <>
      {splitWebLinks(text).map((part, index, parts) =>
        'href' in part ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered whole
          <Fragment key={index}>
            {render?.(part.href, part.text, linksBefore(parts, index)) ?? (
              <WebLink href={part.href} text={part.text} />
            )}
          </Fragment>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered whole
          <span key={index}>{renderText ? renderText(part.text) : part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * One address found in words the caller has already split: shown the way
 * the workspace around it shows its own links, or as an ordinary link.
 */
export function BareLink({
  href,
  text,
  linksBefore,
}: {
  href: string;
  text: string;
  /** How many addresses come before it in the same text. */
  linksBefore: number;
}) {
  const scoped = useContext(OwnLinksContext);
  return scoped?.(href, text, linksBefore) ?? <WebLink href={href} text={text} />;
}

/** How many addresses come before this part. */
function linksBefore(parts: readonly LinkPart[], index: number): number {
  return parts.slice(0, index).filter((part) => 'href' in part).length;
}

/**
 * One address. `nofollow ugc` because people wrote it, not the site;
 * `noopener noreferrer` so the page it opens cannot reach back into this one
 * or learn which workspace page it came from. A click is kept to the link,
 * so a row that opens or edits on click does not also do that.
 */
export function WebLink({ href, text }: { href: string; text: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow ugc"
      onClick={(event) => event.stopPropagation()}
      className="break-all text-accent-soft underline decoration-accent-soft/40 underline-offset-2 transition-colors hover:decoration-accent-soft focus-visible:rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      {text}
    </a>
  );
}
