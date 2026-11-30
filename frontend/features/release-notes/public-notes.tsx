import { dateFormat } from '../../lib/i18n/format.ts';
import type { PublicReleaseNotes } from '../../lib/server-api.ts';
import { noteBlocks } from './note-blocks.ts';

/** "30 November 2026": read by people outside the team, perhaps years later, so with the year. */
export function shippedLine(day: string): string {
  return dateFormat({ day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  );
}

/**
 * A published release's notes, as anyone with the address sees them: the
 * title the team gave it, the day it shipped, and its notes as plain text.
 * No workspace, no people, no links: only what the team chose to publish.
 */
export function PublicNotes({ notes }: { notes: PublicReleaseNotes }) {
  return (
    <main className="mx-auto min-h-[100dvh] w-full max-w-2xl px-4 py-[clamp(3rem,10vh,6rem)]">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-faint">Release notes</p>
      <h1 className="mt-3 text-balance text-[clamp(2rem,5vw,3rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-content">
        {notes.title}
      </h1>
      <p className="mt-3 text-sm text-muted">
        Shipped <time dateTime={notes.shippedOn}>{shippedLine(notes.shippedOn)}</time>
      </p>

      <NoteBody notes={notes.notes} className="mt-10" />

      <p className="mt-16 border-t border-line pt-5 text-xs text-faint">
        Published with Robis. Only what this team chose to share is on this page.
      </p>
    </main>
  );
}

/** A release's notes as plain text: lists from "- " lines, paragraphs from the rest, no links. */
export function NoteBody({ notes, className = '' }: { notes: string; className?: string }) {
  const blocks = noteBlocks(notes);
  return (
    <div className={`space-y-5 text-[15px] leading-relaxed text-content ${className}`}>
      {blocks.length === 0 ? <p className="text-muted">No notes for this release.</p> : null}
      {blocks.map((block, at) =>
        block.kind === 'list' ? (
          // Positions are stable: the notes do not change while the page is open.
          // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no ids, and never reorder.
          <ul key={at} className="space-y-2">
            {block.items.map((item, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: items have no ids, and never reorder.
              <li key={i} className="flex gap-3 break-words">
                <span
                  aria-hidden="true"
                  className="mt-[0.65em] size-1.5 shrink-0 rounded-full bg-accent"
                />
                <span className="min-w-0">{item}</span>
              </li>
            ))}
          </ul>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no ids, and never reorder.
          <p key={at} className="max-w-[65ch] whitespace-pre-line break-words">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}
