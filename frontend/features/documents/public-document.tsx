import { dateFormat } from '../../lib/i18n/format.ts';
import type { PublicDocument } from '../../lib/server-api.ts';
import { MarkdownView } from './markdown-view.tsx';

/** "26 December 2026": read by people outside the team, perhaps much later, so with the year. */
function updatedLine(at: string): string {
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(at),
  );
}

/**
 * A document shared by link, as anyone with the address sees it: its
 * title, when it last changed, its text laid out as it reads (headings,
 * lists, checklists, quotes, code), and the workspace's name only if its
 * editors chose to show it. No people, no comments, no other documents,
 * and still nothing in the text is a link: an address reads as words
 * beside the words it was under, and an issue key is only its key.
 */
export function PublicDocumentPage({ document }: { document: PublicDocument }) {
  const updated = new Date(document.updatedAt).toISOString();
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <p className="text-xs font-medium text-faint">
        {document.workspaceName ? `Shared from ${document.workspaceName}` : 'Shared document'}
      </p>
      <h1 className="mt-3 text-balance break-words text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        {document.title}
      </h1>
      <p className="mt-3 text-sm text-muted">
        Last updated <time dateTime={updated}>{updatedLine(updated)}</time>
      </p>

      {document.text ? (
        <MarkdownView
          text={document.text}
          title={document.title}
          links="inert"
          className="mt-10 max-w-[70ch]"
        />
      ) : (
        <p className="mt-10 text-sm text-muted">This document is empty for now.</p>
      )}

      <footer className="mt-16 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line pt-5 text-xs text-faint">
        <span>Read only. The people who wrote it chose to share this page.</span>
        <a
          href="/"
          className="rounded font-medium text-muted underline-offset-2 hover:text-content hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Made with Robis
        </a>
      </footer>
    </main>
  );
}
