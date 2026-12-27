'use client';

import { FunnelSimpleIcon } from '@phosphor-icons/react';
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';

/** Each filter: what it looks like, what it does, and what a press puts in the box. */
const ROWS: { example: MessageKey; meaning: MessageKey; insert: string }[] = [
  {
    example: 'searchFilters.example.from',
    meaning: 'searchFilters.meaning.from',
    insert: 'from:@',
  },
  {
    example: 'searchFilters.example.assignee',
    meaning: 'searchFilters.meaning.assignee',
    insert: 'assignee:@',
  },
  { example: 'searchFilters.example.in', meaning: 'searchFilters.meaning.in', insert: 'in:#' },
  { example: 'searchFilters.example.on', meaning: 'searchFilters.meaning.on', insert: 'on:' },
  { example: 'searchFilters.example.is', meaning: 'searchFilters.meaning.is', insert: 'is:open' },
  {
    example: 'searchFilters.example.dates',
    meaning: 'searchFilters.meaning.dates',
    insert: 'after:',
  },
  {
    example: 'searchFilters.example.during',
    meaning: 'searchFilters.meaning.during',
    insert: 'during:week',
  },
];

/**
 * A "Filters" button by the search box, opening a short list of what can
 * be typed there. Pressing a line puts that filter in the box. Escape, or a
 * press outside, puts it away and gives focus back to the button.
 */
export function SearchFilterHelp({ onInsert }: { onInsert: (filter: string) => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={wrapper} className="static md:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((was) => !was)}
        className="inline-flex h-full min-h-9 items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 text-sm text-muted transition-colors hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft aria-expanded:text-content"
      >
        <FunnelSimpleIcon aria-hidden="true" className="h-4 w-4" />
        {/* Named aloud on a phone, where only the icon shows. */}
        <span className="sr-only sm:not-sr-only">{t('searchFilters.help')}</span>
      </button>
      {open ? (
        <section
          id={panelId}
          aria-label={t('searchFilters.helpTitle')}
          // Above the box on a phone, where it sits at the foot of the screen.
          className="absolute inset-x-0 bottom-full z-30 mb-2 rounded-xl border border-line bg-raised p-3 shadow-pop md:inset-x-auto md:bottom-auto md:right-0 md:top-full md:mb-0 md:mt-2 md:w-[22rem]"
        >
          <h2 className="text-sm font-medium text-content">{t('searchFilters.helpTitle')}</h2>
          <p className="mt-1 text-xs text-muted">{t('searchFilters.helpLead')}</p>
          <ul className="mt-2 space-y-0.5">
            {ROWS.map((row) => (
              <li key={row.insert}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onInsert(row.insert);
                  }}
                  className="block w-full rounded-md px-2 py-1.5 text-left transition-colors hover:bg-surface focus-visible:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
                >
                  <code className="block break-words font-mono text-xs text-content">
                    {t(row.example)}
                  </code>
                  <span className="block text-xs text-muted">{t(row.meaning)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
