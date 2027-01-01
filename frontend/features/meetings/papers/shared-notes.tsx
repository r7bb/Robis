'use client';

import { UsersThreeIcon } from '@phosphor-icons/react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { formatExact } from '../../../lib/time.ts';
import type { SharedPaperNote } from './use-papers.ts';

const SMALL_BUTTON =
  'inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/** Shared notes on a paper's row, with how many: opens the notes others shared under it. */
export function SharedNotesToggle({
  count,
  open,
  controls,
  onToggle,
}: {
  count: number;
  open: boolean;
  controls: string;
  onToggle: () => void;
}) {
  const { t } = useT();
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={open ? controls : undefined}
      onClick={onToggle}
      className={`${SMALL_BUTTON} ${
        open ? 'bg-content/5 text-content' : 'text-muted hover:bg-content/5 hover:text-content'
      }`}
    >
      <UsersThreeIcon aria-hidden="true" className="size-4" />
      {t('paperNotes.sharedToggle', { count })}
    </button>
  );
}

/**
 * The notes others shared on a paper, newest first: who wrote each, their
 * words and when they last changed them. Only people who may open the
 * paper get them from the server; the reader's own note is not among them.
 */
export function SharedNotesList({
  id,
  notes,
  headingLevel = 'h4',
}: {
  id?: string;
  notes: readonly SharedPaperNote[];
  headingLevel?: 'h3' | 'h4';
}) {
  const { t } = useT();
  const Heading = headingLevel;
  return (
    <section id={id} className="basis-full space-y-2 pt-1">
      <Heading className="text-xs font-medium text-muted">{t('paperNotes.sharedHeading')}</Heading>
      <p className="text-[0.6875rem] text-faint">{t('paperNotes.sharedAbout')}</p>
      <ul className="space-y-2">
        {notes.map((one) => (
          <li key={one.userId} className="rounded-md border border-line/70 bg-raised px-2.5 py-2">
            <p className="flex flex-wrap items-baseline gap-x-2 text-xs">
              <span className="font-medium text-content">{one.name}</span>
              <time dateTime={one.updatedAt} className="text-[0.6875rem] text-faint">
                {t('paperNotes.sharedChanged', { when: formatExact(one.updatedAt) })}
              </time>
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-content">{one.note}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
