'use client';

import { CaretDownIcon, CaretUpIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { MEETING_PAPERS_MAX } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { ToolDialog } from '../../board/tool-dialog.tsx';
import { documentsQuery } from '../../documents/documents-query.ts';
import { useMeetingAgenda } from '../agenda/use-agenda.ts';
import {
  agendaPapersToAdd,
  type ChosenPaper,
  matchingDocuments,
  movePaper,
  withoutPaper,
  withPaper,
  withPapers,
} from './papers-model.ts';
import { type MeetingPaper, useSetPapers } from './use-papers.ts';

const ICON_BUTTON =
  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-30 disabled:hover:bg-transparent';

/**
 * Add papers, or Edit papers once there are some: a dialog that finds
 * the workspace's published documents by title, and puts the chosen ones
 * in reading order. Nothing changes until Save.
 */
export function EditPapers({
  workspaceId,
  meetingId,
  papers,
}: {
  workspaceId: string;
  meetingId: string;
  papers: readonly MeetingPaper[];
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs font-medium text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t(papers.length === 0 ? 'meetingPapers.add' : 'meetingPapers.edit')}
      </button>
      {open ? (
        <ToolDialog
          title={t('meetingPapers.dialogTitle')}
          width="w-[min(32rem,calc(100%-2rem))]"
          onClose={() => setOpen(false)}
        >
          <PapersEditor
            workspaceId={workspaceId}
            meetingId={meetingId}
            initial={papers.map(({ documentId, title }) => ({ documentId, title }))}
            onDone={() => setOpen(false)}
          />
        </ToolDialog>
      ) : null}
    </>
  );
}

function PapersEditor({
  workspaceId,
  meetingId,
  initial,
  onDone,
}: {
  workspaceId: string;
  meetingId: string;
  initial: ChosenPaper[];
  onDone: () => void;
}) {
  const { t } = useT();
  const [chosen, setChosen] = useState<ChosenPaper[]>(initial);
  const save = useSetPapers(workspaceId, meetingId);
  const full = chosen.length >= MEETING_PAPERS_MAX;
  const error = save.error
    ? save.error instanceof ApiError
      ? save.error.message
      : t('meetingPapers.saveFailed')
    : null;

  return (
    <div className="space-y-4">
      <ChosenList
        chosen={chosen}
        onMove={(index, step) => setChosen((list) => movePaper(list, index, step))}
        onRemove={(documentId) => setChosen((list) => withoutPaper(list, documentId))}
      />
      {full ? (
        <p className="text-xs text-muted">{t('meetingPapers.full', { max: MEETING_PAPERS_MAX })}</p>
      ) : (
        <AddAgendaPapers
          workspaceId={workspaceId}
          meetingId={meetingId}
          chosen={chosen}
          onAdd={(papers) => setChosen((list) => withPapers(list, papers, MEETING_PAPERS_MAX))}
        />
      )}
      {full ? null : (
        <DocumentSearch
          workspaceId={workspaceId}
          chosen={chosen}
          onAdd={(paper) => setChosen((list) => withPaper(list, paper, MEETING_PAPERS_MAX))}
        />
      )}
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onDone}>{t('meetingPapers.cancel')}</Button>
        <Button
          variant="primary"
          disabled={save.isPending}
          onClick={() =>
            save.mutate(
              chosen.map((paper) => paper.documentId),
              { onSuccess: onDone },
            )
          }
        >
          {save.isPending ? t('meetingPapers.saving') : t('meetingPapers.save')}
        </Button>
      </div>
    </div>
  );
}

/**
 * The documents the agenda's items rest on that are not papers yet, added
 * in agenda order with one press; nothing shows when there are none.
 */
function AddAgendaPapers({
  workspaceId,
  meetingId,
  chosen,
  onAdd,
}: {
  workspaceId: string;
  meetingId: string;
  chosen: readonly ChosenPaper[];
  onAdd: (papers: ChosenPaper[]) => void;
}) {
  const { plural } = useT();
  const agenda = useMeetingAgenda(workspaceId, meetingId);
  // Only as many as there is room for, so the count says what one press adds.
  const toAdd = agendaPapersToAdd(chosen, agenda.data?.items ?? []).slice(
    0,
    MEETING_PAPERS_MAX - chosen.length,
  );
  if (toAdd.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => onAdd(toAdd)}
      className="inline-flex min-h-6 items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
    >
      <PlusIcon aria-hidden="true" className="size-3.5 shrink-0" />
      {plural('meetingPapers.addAgenda', toAdd.length)}
    </button>
  );
}

/** The papers chosen, in reading order, each moved or removed by its own buttons. */
function ChosenList({
  chosen,
  onMove,
  onRemove,
}: {
  chosen: readonly ChosenPaper[];
  onMove: (index: number, step: -1 | 1) => void;
  onRemove: (documentId: string) => void;
}) {
  const { t } = useT();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="space-y-1.5">
      <h3 id={headingId} className="text-xs font-medium text-muted">
        {t('meetingPapers.chosenHeading')}
      </h3>
      {chosen.length === 0 ? (
        <p className="text-xs text-faint">{t('meetingPapers.chosenNone')}</p>
      ) : (
        <ol className="space-y-1">
          {chosen.map((paper, index) => (
            <li key={paper.documentId} className="flex items-center gap-1">
              <span className="min-w-0 flex-1 truncate text-sm text-content">{paper.title}</span>
              <button
                type="button"
                aria-label={t('meetingPapers.moveUpLabel', { title: paper.title })}
                disabled={index === 0}
                onClick={() => onMove(index, -1)}
                className={ICON_BUTTON}
              >
                <CaretUpIcon aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={t('meetingPapers.moveDownLabel', { title: paper.title })}
                disabled={index === chosen.length - 1}
                onClick={() => onMove(index, 1)}
                className={ICON_BUTTON}
              >
                <CaretDownIcon aria-hidden="true" className="size-4" />
              </button>
              <button
                type="button"
                aria-label={t('meetingPapers.removeLabel', { title: paper.title })}
                onClick={() => onRemove(paper.documentId)}
                className={ICON_BUTTON}
              >
                <XIcon aria-hidden="true" className="size-4" />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Find a published document of the workspace by its title, and add it. */
function DocumentSearch({
  workspaceId,
  chosen,
  onAdd,
}: {
  workspaceId: string;
  chosen: readonly ChosenPaper[];
  onAdd: (paper: ChosenPaper) => void;
}) {
  const { t } = useT();
  const fieldId = useId();
  const [query, setQuery] = useState('');
  const documents = useQuery(documentsQuery(workspaceId));
  const matches = matchingDocuments(documents.data?.documents ?? [], query, chosen);

  return (
    <div className="space-y-1.5">
      <label htmlFor={fieldId} className="block text-xs text-muted">
        {t('meetingPapers.search')}
      </label>
      <input
        id={fieldId}
        type="search"
        value={query}
        autoComplete="off"
        onChange={(event) => setQuery(event.target.value)}
        className="w-full min-w-0 rounded-md border border-line bg-surface px-2 py-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 sm:py-1.5 sm:text-sm"
      />
      {documents.isPending ? (
        <p className="text-xs text-faint">{t('meetingPapers.searchLoading')}</p>
      ) : documents.isError ? (
        <InlineError>{t('meetingPapers.searchFailed')}</InlineError>
      ) : matches.length === 0 ? (
        <p className="text-xs text-faint">
          {t(query.trim() === '' ? 'meetingPapers.noneLeft' : 'meetingPapers.noMatches')}
        </p>
      ) : (
        <ul className="space-y-1">
          {matches.map((doc) => (
            <li key={doc.id} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm text-content">{doc.title}</span>
              <button
                type="button"
                aria-label={t('meetingPapers.addOneLabel', { title: doc.title })}
                onClick={() => onAdd({ documentId: doc.id, title: doc.title })}
                className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-accent-soft transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
              >
                <PlusIcon aria-hidden="true" className="size-3.5" />
                {t('meetingPapers.addOne')}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
