'use client';

import { PlusIcon } from '@phosphor-icons/react';
import { AGENDA_ITEM_MINUTES_MAX, contracts, MEETING_AGENDA_MAX } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Button, InlineError } from '../../../components/ui/primitives.tsx';
import { ApiError, call } from '../../../lib/api.ts';
import { dateFormat } from '../../../lib/i18n/format.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { ToolDialog } from '../../board/tool-dialog.tsx';
import { useSeatsOffered } from '../../organization/use-organization.ts';
import { movePaper } from '../papers/papers-model.ts';
import { useMeetingPapers } from '../papers/use-papers.ts';
import { AgendaItemFields, type Choices } from './agenda-item-fields.tsx';
import {
  blankDraft,
  type DraftItem,
  draftFrom,
  draftProblem,
  draftsFromPrevious,
  draftsToBody,
} from './agenda-model.ts';
import { PapersDueField, type PapersDueLimits } from './papers-due-field.tsx';
import {
  type AgendaItem,
  type PreviousAgenda,
  usePreviousAgenda,
  useSetAgenda,
} from './use-agenda.ts';

/**
 * Add an agenda, or Edit agenda once there is one: a dialog of items in
 * order, each with its title, purpose, minutes, presenter, document and
 * notes (and, in organization mode, whether it is a closed session item),
 * moved up or down or removed by its own buttons, and the day the papers
 * are due. An empty list may start from the agenda of the meeting before.
 * Nothing changes until Save.
 */
export function EditAgenda({
  workspaceId,
  meetingId,
  items,
  papersDue,
}: {
  workspaceId: string;
  meetingId: string;
  items: readonly AgendaItem[];
  papersDue: PapersDueLimits;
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
        {t(items.length === 0 ? 'meetingAgenda.add' : 'meetingAgenda.edit')}
      </button>
      {open ? (
        <ToolDialog
          title={t('meetingAgenda.dialogTitle')}
          width="w-[min(36rem,calc(100%-2rem))]"
          onClose={() => setOpen(false)}
        >
          <AgendaEditor
            workspaceId={workspaceId}
            meetingId={meetingId}
            initial={items.map(draftFrom)}
            papersDue={papersDue}
            onDone={() => setOpen(false)}
          />
        </ToolDialog>
      ) : null}
    </>
  );
}

/** The people and papers an item may name. */
function useChoices(workspaceId: string, meetingId: string): Choices {
  const members = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => call(contracts['members.list'], { params: { workspaceId } }),
  });
  const papers = useMeetingPapers(workspaceId, meetingId);
  const organizationMode = useSeatsOffered(workspaceId);
  return {
    workspaceId,
    organizationMode,
    people: (members.data?.members ?? [])
      .filter((member) => member.kind !== 'agent')
      .map((member) => ({ id: member.userId, name: member.name })),
    papers: (papers.data?.papers ?? []).map((paper) => ({
      id: paper.documentId,
      title: paper.title,
    })),
  };
}

type CopiedFrom = NonNullable<PreviousAgenda['from']>;

/**
 * Copy the last agenda: fills the empty list with the items of the
 * meeting before, or says there is none. Nothing is saved.
 */
function CopyLastAgenda({
  workspaceId,
  meetingId,
  onCopy,
}: {
  workspaceId: string;
  meetingId: string;
  onCopy: (answer: PreviousAgenda) => void;
}) {
  const { t } = useT();
  const previous = usePreviousAgenda(workspaceId, meetingId);
  const copy = () =>
    previous.mutate(undefined, {
      onSuccess: (answer) => {
        if (answer.from) onCopy(answer);
      },
    });
  return (
    <div className="space-y-2">
      <Button disabled={previous.isPending} onClick={copy}>
        {previous.isPending ? t('meetingAgenda.copying') : t('meetingAgenda.copyLast')}
      </Button>
      {previous.data && previous.data.from === null ? (
        <p role="status" className="text-xs text-muted">
          {t('meetingAgenda.copyNone')}
        </p>
      ) : null}
      {previous.isError ? <InlineError>{t('meetingAgenda.copyFailed')}</InlineError> : null}
    </div>
  );
}

/** Where the copied items came from: the meeting's title and its day. */
function CopiedNote({ from }: { from: CopiedFrom }) {
  const { t } = useT();
  const date = dateFormat({ dateStyle: 'medium' }).format(new Date(from.startsAt));
  return (
    <p role="status" className="break-words text-xs text-muted">
      {t('meetingAgenda.copiedFrom', { title: from.title, date })}
    </p>
  );
}

function AgendaEditor({
  workspaceId,
  meetingId,
  initial,
  papersDue,
  onDone,
}: {
  workspaceId: string;
  meetingId: string;
  initial: DraftItem[];
  papersDue: PapersDueLimits;
  onDone: () => void;
}) {
  const { t } = useT();
  const [drafts, setDrafts] = useState<DraftItem[]>(initial);
  // The date field's value: a day, or empty for no deadline.
  const [dueOn, setDueOn] = useState(papersDue.on ?? '');
  const [problemShown, setProblemShown] = useState(false);
  const [copiedFrom, setCopiedFrom] = useState<CopiedFrom | null>(null);
  const nextKey = useRef(0);
  const choices = useChoices(workspaceId, meetingId);
  const save = useSetAgenda(workspaceId, meetingId);
  const full = drafts.length >= MEETING_AGENDA_MAX;
  const problem = draftProblem(drafts);
  const error = save.error
    ? save.error instanceof ApiError
      ? save.error.message
      : t('meetingAgenda.saveFailed')
    : null;

  const change = (index: number, draft: DraftItem) =>
    setDrafts((list) => list.map((one, at) => (at === index ? draft : one)));
  const add = () => {
    nextKey.current += 1;
    setDrafts((list) => [...list, blankDraft(`new-${nextKey.current}`)]);
  };
  const copied = (answer: PreviousAgenda) => {
    setDrafts(draftsFromPrevious(answer.items, nextKey.current + 1));
    nextKey.current += answer.items.length;
    setCopiedFrom(answer.from);
  };
  const submit = () => {
    if (problem) {
      setProblemShown(true);
      return;
    }
    save.mutate({ items: draftsToBody(drafts), papersDueOn: dueOn || null }, { onSuccess: onDone });
  };

  return (
    <div className="space-y-4">
      {copiedFrom ? <CopiedNote from={copiedFrom} /> : null}
      {drafts.length === 0 ? (
        <div className="space-y-2">
          <p className="text-xs text-faint">{t('meetingAgenda.chosenNone')}</p>
          <CopyLastAgenda workspaceId={workspaceId} meetingId={meetingId} onCopy={copied} />
        </div>
      ) : (
        <ol className="space-y-3">
          {drafts.map((draft, index) => (
            <AgendaItemFields
              key={draft.key}
              draft={draft}
              number={index + 1}
              isFirst={index === 0}
              isLast={index === drafts.length - 1}
              choices={choices}
              onChange={(next) => change(index, next)}
              onMove={(step) => setDrafts((list) => movePaper(list, index, step))}
              onRemove={() => setDrafts((list) => list.filter((_, at) => at !== index))}
            />
          ))}
        </ol>
      )}
      {full ? (
        <p className="text-xs text-muted">{t('meetingAgenda.full', { max: MEETING_AGENDA_MAX })}</p>
      ) : (
        <Button onClick={add}>
          <PlusIcon aria-hidden="true" className="size-4" />
          {t('meetingAgenda.addItem')}
        </Button>
      )}
      <PapersDueField value={dueOn} latestOn={papersDue.latestOn} onChange={setDueOn} />
      {problemShown && problem ? (
        <InlineError>
          {problem.kind === 'title'
            ? t('meetingAgenda.problem.title', { n: problem.number })
            : t('meetingAgenda.problem.minutes', {
                n: problem.number,
                max: AGENDA_ITEM_MINUTES_MAX,
              })}
        </InlineError>
      ) : null}
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button onClick={onDone}>{t('meetingAgenda.cancel')}</Button>
        <Button variant="primary" disabled={save.isPending} onClick={submit}>
          {save.isPending ? t('meetingAgenda.saving') : t('meetingAgenda.save')}
        </Button>
      </div>
    </div>
  );
}
