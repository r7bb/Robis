import type { ReactNode } from 'react';
import { splitWebLinks } from '../lib/web-links.ts';

/**
 * Text with each web address in it a link that opens in a new tab. The
 * words between addresses go through `renderText` when given (to mark
 * @names, say), so a handle inside an address is never read as a person.
 */
export function LinkedText({
  text,
  renderText,
}: {
  text: string;
  renderText?: (text: string) => ReactNode;
}) {
  return (
    <>
      {splitWebLinks(text).map((part, index) =>
        'href' in part ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered whole
          <WebLink key={index} href={part.href} text={part.text} />
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: split output is positional and re-rendered whole
          <span key={index}>{renderText ? renderText(part.text) : part.text}</span>
        ),
      )}
    </>
  );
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
