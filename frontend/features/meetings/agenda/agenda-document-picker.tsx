'use client';

import { FileTextIcon, LinkIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { InlineError } from '../../../components/ui/primitives.tsx';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { documentsQuery } from '../../documents/documents-query.ts';
import { INPUT } from '../meeting-form-parts.tsx';
import { matchingDocuments } from '../papers/papers-model.ts';

type LinkedDocument = { id: string; title: string };

const SMALL_BUTTON =
  'inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * An item's document: the one linked, with a way to take it off, or a
 * search of the workspace's published documents that offers the meeting's
 * papers first.
 */
export function AgendaDocumentPicker({
  workspaceId,
  papers,
  linked,
  onChange,
}: {
  workspaceId: string;
  papers: readonly LinkedDocument[];
  linked: LinkedDocument | null;
  onChange: (document: LinkedDocument | null) => void;
}) {
  const { t } = useT();
  const [searching, setSearching] = useState(false);

  if (linked) {
    return (
      <div>
        <p className="mb-1 text-xs font-medium text-muted">{t('meetingAgenda.documentLabel')}</p>
        <div className="flex items-center gap-2">
          <FileTextIcon aria-hidden="true" className="size-4 shrink-0 text-faint" />
          <span className="min-w-0 flex-1 truncate text-sm text-content">{linked.title}</span>
          <button
            type="button"
            aria-label={t('meetingAgenda.unlinkLabel', { title: linked.title })}
            onClick={() => onChange(null)}
            className={SMALL_BUTTON}
          >
            {t('meetingAgenda.unlink')}
          </button>
        </div>
      </div>
    );
  }
  if (!searching) {
    return (
      <button type="button" onClick={() => setSearching(true)} className={`${SMALL_BUTTON} -ml-2`}>
        <LinkIcon aria-hidden="true" className="size-3.5" />
        {t('meetingAgenda.linkDocument')}
      </button>
    );
  }
  return (
    <DocumentSearch
      workspaceId={workspaceId}
      papers={papers}
      onPick={(document) => {
        setSearching(false);
        onChange(document);
      }}
      onCancel={() => setSearching(false)}
    />
  );
}

/**
 * Find a published document by its title: the meeting's papers first, then
 * the rest. The agenda editor's picker, and a presenter's own paper.
 */
export function DocumentSearch({
  workspaceId,
  papers,
  onPick,
  onCancel,
}: {
  workspaceId: string;
  papers: readonly LinkedDocument[];
  onPick: (document: LinkedDocument) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const fieldId = useId();
  const [query, setQuery] = useState('');
  const documents = useQuery(documentsQuery(workspaceId));
  const words = query.trim().toLocaleLowerCase();
  const paperMatches = papers.filter((paper) => paper.title.toLocaleLowerCase().includes(words));
  const others = matchingDocuments(
    documents.data?.documents ?? [],
    query,
    papers.map((paper) => ({ documentId: paper.id, title: paper.title })),
  );

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={fieldId} className="block text-xs font-medium text-muted">
          {t('meetingAgenda.search')}
        </label>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-6 rounded px-1.5 text-xs text-faint hover:text-content"
        >
          {t('meetingAgenda.cancel')}
        </button>
      </div>
      <input
        id={fieldId}
        type="search"
        value={query}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        className={INPUT}
      />
      {paperMatches.length > 0 ? (
        <Matches
          heading={t('meetingAgenda.papersHeading')}
          matches={paperMatches}
          onPick={onPick}
        />
      ) : null}
      <OtherDocuments
        documents={documents}
        others={others}
        afterPapers={paperMatches.length > 0}
        onPick={onPick}
      />
    </div>
  );
}

/** The published documents that match, other than the papers, or why there are none. */
function OtherDocuments({
  documents,
  others,
  afterPapers,
  onPick,
}: {
  documents: { isPending: boolean; isError: boolean };
  others: readonly LinkedDocument[];
  afterPapers: boolean;
  onPick: (document: LinkedDocument) => void;
}) {
  const { t } = useT();
  if (documents.isPending) {
    return <p className="text-xs text-faint">{t('meetingAgenda.searchLoading')}</p>;
  }
  if (documents.isError) return <InlineError>{t('meetingAgenda.searchFailed')}</InlineError>;
  if (others.length > 0) {
    return (
      <Matches
        heading={afterPapers ? t('meetingAgenda.otherHeading') : null}
        matches={others}
        onPick={onPick}
      />
    );
  }
  return afterPapers ? null : <p className="text-xs text-faint">{t('meetingAgenda.noMatches')}</p>;
}

function Matches({
  heading,
  matches,
  onPick,
}: {
  heading: string | null;
  matches: readonly LinkedDocument[];
  onPick: (document: LinkedDocument) => void;
}) {
  const { t } = useT();
  const headingId = useId();
  return (
    <div>
      {heading ? (
        <p id={headingId} className="mb-1 text-[0.6875rem] font-medium text-faint">
          {heading}
        </p>
      ) : null}
      <ul aria-labelledby={heading ? headingId : undefined} className="space-y-1">
        {matches.map((doc) => (
          <li key={doc.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm text-content">{doc.title}</span>
            <button
              type="button"
              aria-label={t('meetingAgenda.linkOneLabel', { title: doc.title })}
              onClick={() => onPick({ id: doc.id, title: doc.title })}
              className={SMALL_BUTTON}
            >
              {t('meetingAgenda.linkOne')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
