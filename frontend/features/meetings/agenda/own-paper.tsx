'use client';

import { FileArrowUpIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { InlineError } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { reveal } from '../../../lib/use-scroll-to-hash.ts';
import { useMeetingPapers } from '../papers/use-papers.ts';
import { DocumentSearch } from './agenda-document-picker.tsx';
import { ownPaperAction, ownPaperAnchor, ownPaperOpensAt } from './agenda-model.ts';
import { useItemTitleText } from './closed-session.tsx';
import { type AgendaItem, useSetOwnPaper } from './use-agenda.ts';

/**
 * A presenter's own paper, on the agenda card under an item they bring:
 * "Add your paper", or "Change paper" and "Take it off" once one is linked,
 * opening the same document search the agenda editor uses, with the
 * meeting's papers first. The server says which items are theirs to do
 * (`ownPaper`); linking one takes off the Paper due mark and Your day's
 * row. A link from Your day (`#agenda-<meeting>-paper-<item>`) opens the
 * search at once and brings it into view.
 */

const BUTTON =
  'inline-flex min-h-6 items-center gap-1 rounded-md px-2 py-0.5 text-xs text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60';

const ACTION_WORDS = {
  add: { text: 'meetingAgenda.ownPaper.add', label: 'meetingAgenda.ownPaper.addLabel' },
  change: { text: 'meetingAgenda.ownPaper.change', label: 'meetingAgenda.ownPaper.changeLabel' },
} as const satisfies Record<'add' | 'change', { text: MessageKey; label: MessageKey }>;

export function OwnPaper({
  workspaceId,
  meetingId,
  item,
}: {
  workspaceId: string;
  meetingId: string;
  item: AgendaItem;
}) {
  const { t } = useT();
  const titleText = useItemTitleText();
  const box = useRef<HTMLDivElement>(null);
  // The card mounts in the browser only, once the agenda has loaded.
  const [fromLink] = useState(
    () =>
      typeof window !== 'undefined' && ownPaperOpensAt(window.location.hash, meetingId, item.id),
  );
  const [searching, setSearching] = useState(fromLink);
  const save = useSetOwnPaper(workspaceId, meetingId, item.id);

  useEffect(() => {
    if (fromLink && box.current) reveal(box.current);
  }, [fromLink]);

  const words = ACTION_WORDS[ownPaperAction(item)];
  return (
    <div id={ownPaperAnchor(meetingId, item.id)} ref={box} className="mt-1.5 scroll-mt-24">
      {searching ? (
        <PaperSearch
          workspaceId={workspaceId}
          meetingId={meetingId}
          onPick={(document) => {
            setSearching(false);
            save.mutate(document.id);
          }}
          onCancel={() => setSearching(false)}
        />
      ) : (
        <div className="-ml-2 flex flex-wrap items-center gap-1">
          <button
            type="button"
            aria-label={t(words.label, { item: titleText(item) })}
            disabled={save.isPending}
            onClick={() => setSearching(true)}
            className={BUTTON}
          >
            <FileArrowUpIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {t(words.text)}
          </button>
          {item.document ? (
            <button
              type="button"
              aria-label={t('meetingAgenda.ownPaper.removeLabel', { title: item.document.title })}
              disabled={save.isPending}
              onClick={() => save.mutate(null)}
              className={BUTTON}
            >
              {t('meetingAgenda.ownPaper.remove')}
            </button>
          ) : null}
        </div>
      )}
      {save.isError ? <InlineError>{t('meetingAgenda.ownPaper.failed')}</InlineError> : null}
    </div>
  );
}

/** The document search, the meeting's papers first, read only once it is open. */
function PaperSearch({
  workspaceId,
  meetingId,
  onPick,
  onCancel,
}: {
  workspaceId: string;
  meetingId: string;
  onPick: (document: { id: string; title: string }) => void;
  onCancel: () => void;
}) {
  const papers = useMeetingPapers(workspaceId, meetingId);
  const listed = (papers.data?.papers ?? []).map((paper) => ({
    id: paper.documentId,
    title: paper.title,
  }));
  return (
    <DocumentSearch workspaceId={workspaceId} papers={listed} onPick={onPick} onCancel={onCancel} />
  );
}
