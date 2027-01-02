'use client';

import { branchName } from '@robis/shared';
import { useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { useCopy } from '../../lib/use-copy.ts';
import { type CopiedWhat, copiedWords } from './card-link-words.ts';

/**
 * Y on a focused card copies its link and Shift-Y its branch name, as on the
 * issue's own page: a short note at the foot of the board says it did (or
 * could not), heard politely by a screen reader without taking focus from
 * the card.
 */

export function useCardLinkCopy(workspaceId: string) {
  const { locale } = useT();
  const { said, copy } = useCopy();
  const [last, setLast] = useState<{ what: CopiedWhat; key: string }>({ what: 'link', key: '' });
  const copyLink = (card: { id: string; key: string }) => {
    setLast({ what: 'link', key: card.key });
    void copy(new URL(issueHref(workspaceId, card.id), window.location.origin).href);
  };
  const copyBranch = (card: { key: string; title: string }) => {
    setLast({ what: 'branch', key: card.key });
    void copy(branchName(card.key, card.title));
  };
  return { copyLink, copyBranch, note: copiedWords(said, last.what, last.key, locale) };
}

/** Above the undo note's place, so the two never cover each other. */
export function CopiedNote({ note }: { note: string | null }) {
  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-16 z-40 flex justify-center px-4"
    >
      {note ? (
        <p className="rounded-full border border-line bg-raised px-4 py-1.5 text-sm text-content shadow-pop">
          {note}
        </p>
      ) : null}
    </div>
  );
}
