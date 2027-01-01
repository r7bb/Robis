'use client';

import { FileTextIcon, PrinterIcon } from '@phosphor-icons/react';
import { agendaProgress, type RunningProgress, tookMinutes } from '@robis/shared';
import Link from 'next/link';
import { type ReactNode, useId, useState } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../../lib/links.ts';
import { formatTime } from '../../../lib/time.ts';
import { ActionsArisingDisclosure } from './actions-arising.tsx';
import { agendaAnchor, agendaOpensAt, consentGroups, type NumberedItem } from './agenda-model.ts';
import { PURPOSE_LABEL, PURPOSE_PILL } from './agenda-purpose.ts';
import {
  PaceLine,
  RunAnnouncer,
  RunControls,
  RunningClock,
  TookNote,
  useAgendaClock,
} from './agenda-run.tsx';
import { ClosedMark, ItemTitle, useItemTitleText } from './closed-session.tsx';
import { ConsentGroup, ConsentMark } from './consent-agenda.tsx';
import { EditAgenda } from './edit-agenda.tsx';
import { OwnPaper } from './own-paper.tsx';
import { PaperDueMark, PapersDueLine } from './paper-due.tsx';
import { type AgendaAnswer, type AgendaItem, useMeetingAgenda } from './use-agenda.ts';

const TOGGLE =
  '-ml-2 mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const LINK =
  'inline-flex min-h-6 min-w-0 items-center gap-1 rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A meeting's agenda, opened from its card as its papers are: the items
 * in order, each with when it starts, what it is for, its minutes, who
 * brings it and its document, under the actions from the last meeting.
 * Its organiser or an admin edits it, and runs it in the meeting: everyone
 * sees the item running now and what the finished ones took. Consent
 * items come first, grouped, until one is taken out for discussion. A
 * closed session item shows a lock, or "Closed session item" alone to a
 * reader the server gives no title. With a papers deadline, an item still
 * waiting for its paper is marked due, then late, and its presenter adds
 * it there themselves. A link to `#agenda-<meeting id>`, or to one item's
 * paper (Your day's papers to hand in), opens it at once.
 */
export function MeetingAgenda({
  workspaceId,
  meetingId,
  onShowMotions,
}: {
  workspaceId: string;
  meetingId: string;
  /** Opens the meeting's Motions, where a consent agenda moved is seconded and voted on. */
  onShowMotions?: (() => void) | undefined;
}) {
  const { t } = useT();
  // The card mounts once the meetings have loaded, in the browser only.
  const [open, setOpen] = useState(
    () => typeof window !== 'undefined' && agendaOpensAt(window.location.hash, meetingId),
  );
  if (!open) {
    return (
      <button
        type="button"
        id={agendaAnchor(meetingId)}
        onClick={() => setOpen(true)}
        className={TOGGLE}
      >
        {t('meetingAgenda.section')}
      </button>
    );
  }
  return (
    <AgendaPanel
      workspaceId={workspaceId}
      meetingId={meetingId}
      onShowMotions={onShowMotions}
      onClose={() => setOpen(false)}
    />
  );
}

/** Which meeting's agenda, and the way to its Motions. */
type AgendaWhere = {
  workspaceId: string;
  meetingId: string;
  onShowMotions?: (() => void) | undefined;
};

function AgendaPanel({ onClose, ...where }: AgendaWhere & { onClose: () => void }) {
  const { workspaceId, meetingId } = where;
  const { t } = useT();
  const headingId = useId();
  const answer = useMeetingAgenda(workspaceId, meetingId);
  const items = answer.data?.items ?? [];

  return (
    <section
      id={agendaAnchor(meetingId)}
      aria-labelledby={headingId}
      className="mt-3 basis-full scroll-mt-24 space-y-2 rounded-lg border border-line/70 bg-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-xs font-medium text-muted">
          {t('meetingAgenda.section')}
        </h3>
        <div className="flex items-center gap-1">
          {answer.data?.canEdit ? (
            <EditAgenda
              workspaceId={workspaceId}
              meetingId={meetingId}
              items={items}
              papersDue={{
                on: answer.data.papersDueOn,
                latestOn: answer.data.papersDueLatestOn,
              }}
            />
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="min-h-6 rounded px-1.5 text-xs text-faint hover:text-content"
          >
            {t('meeting.close')}
          </button>
        </div>
      </div>
      <ActionsArisingDisclosure workspaceId={workspaceId} meetingId={meetingId} />
      {answer.isPending ? (
        <p className="text-xs text-faint">{t('meetingAgenda.loading')}</p>
      ) : answer.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('meetingAgenda.loadFailed')}
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-faint">{t('meetingAgenda.none')}</p>
      ) : (
        <AgendaList {...where} agenda={answer.data} />
      )}
    </section>
  );
}

/**
 * The items as the meeting runs them: the chair's buttons, how the meeting
 * stands against its plan, the consent agenda grouped first, the other
 * items with the running one's clock, the Runs line and the print link.
 */
function AgendaList({ agenda, ...where }: AgendaWhere & { agenda: AgendaAnswer }) {
  const { workspaceId, meetingId } = where;
  const { t } = useT();
  const titleText = useItemTitleText();
  const { items } = agenda;
  const now = useAgendaClock(agenda.running?.itemId ?? null);
  const progress = agendaProgress(items, now);
  const runningItem = progress.running ? items[progress.running.index] : undefined;
  const runningTitle = runningItem ? titleText(runningItem) : null;
  return (
    <>
      <RunAnnouncer phase={progress.phase} title={runningTitle} />
      {agenda.canEdit ? (
        <RunControls workspaceId={workspaceId} meetingId={meetingId} phase={progress.phase} />
      ) : null}
      <PaceLine progress={progress} />
      <GroupedItems {...where} agenda={agenda} running={progress.running} />
      <RunLine total={agenda.totalMinutes} length={agenda.meetingMinutes} />
      <PapersDueLine papersDueOn={agenda.papersDueOn} />
      <Link
        href={`/workspaces/${workspaceId}/meetings/${meetingId}/pack`}
        className={`${LINK} gap-1.5 text-xs`}
      >
        <PrinterIcon aria-hidden="true" className="size-4" />
        {t('meetingAgenda.print')}
      </Link>
    </>
  );
}

/** The consent agenda's items grouped first, then the rest in order. */
function GroupedItems({
  workspaceId,
  meetingId,
  onShowMotions,
  agenda,
  running,
}: AgendaWhere & { agenda: AgendaAnswer; running: RunningProgress | null }) {
  const { consent } = agenda;
  const groups = consentGroups(agenda.items);
  const mayPull = consent.mayPull && consent.motionId === null;
  const rows = (list: readonly NumberedItem[]) => (
    <ItemRows
      workspaceId={workspaceId}
      meetingId={meetingId}
      list={list}
      running={running}
      mayPull={mayPull}
    />
  );
  return (
    <>
      {groups.consent.length > 0 ? (
        <ConsentGroup
          workspaceId={workspaceId}
          meetingId={meetingId}
          consent={consent}
          count={groups.consent.length}
          onShowMotions={onShowMotions}
        >
          {rows(groups.consent)}
        </ConsentGroup>
      ) : null}
      {groups.rest.length > 0 ? rows(groups.rest) : null}
    </>
  );
}

/** Items in a list, each with its number on the whole agenda and what the consent agenda adds. */
function ItemRows({
  workspaceId,
  meetingId,
  list,
  running,
  mayPull,
}: {
  workspaceId: string;
  meetingId: string;
  list: readonly NumberedItem[];
  running: RunningProgress | null;
  mayPull: boolean;
}) {
  return (
    <ol className="space-y-2.5">
      {list.map(({ item, number }) => (
        <AgendaRow
          key={item.id}
          workspaceId={workspaceId}
          meetingId={meetingId}
          number={number}
          item={item}
          running={running?.index === number - 1 ? running : null}
        >
          <ConsentMark
            workspaceId={workspaceId}
            meetingId={meetingId}
            item={item}
            mayPull={mayPull}
          />
        </AgendaRow>
      ))}
    </ol>
  );
}

/** How long the items take against the meeting's length, in a warning tone when they run over. */
export function RunLine({ total, length }: { total: number; length: number }) {
  const { t } = useT();
  if (total === 0) return null;
  const over = total > length;
  return (
    <p className={`text-xs tabular-nums ${over ? 'font-medium text-amber-300' : 'text-faint'}`}>
      {t('meetingAgenda.runs', { total, length })}
    </p>
  );
}

/**
 * One item: its start, number and title, then what it is for, its minutes,
 * presenter and document, and for its presenter the way to add their
 * paper. The item running now stands out with its clock;
 * a finished one is muted, with the minutes it took. `children` goes
 * last: what the consent agenda adds.
 */
function AgendaRow({
  workspaceId,
  meetingId,
  number,
  item,
  running,
  children,
}: {
  workspaceId: string;
  meetingId: string;
  number: number;
  item: AgendaItem;
  running: RunningProgress | null;
  children?: ReactNode;
}) {
  const took = running ? null : tookMinutes(item.startedAt, item.endedAt);
  return (
    <li
      aria-current={running ? 'step' : undefined}
      className={`flex gap-3 ${running ? '-mx-2 rounded-md bg-accent/10 px-2 py-1.5 ring-1 ring-accent/30' : ''}`}
    >
      <span className="w-16 shrink-0 whitespace-nowrap pt-0.5 text-xs tabular-nums text-muted">
        {formatTime(item.startsAt)}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`break-words text-sm ${took === null ? 'text-content' : 'text-muted'}`}>
          <span className="tabular-nums text-faint">{number}.</span> <ItemTitle item={item} />
        </p>
        {running ? (
          <p className="mt-1 text-xs text-content">
            <RunningClock running={running} />
          </p>
        ) : null}
        <ItemDetails workspaceId={workspaceId} item={item} took={took} />
        {item.ownPaper ? (
          <OwnPaper workspaceId={workspaceId} meetingId={meetingId} item={item} />
        ) : null}
        {item.notes ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{item.notes}</p>
        ) : null}
        {children}
      </div>
    </li>
  );
}

/** An item's line of details: what it took, its purpose, minutes, presenter and document. */
function ItemDetails({
  workspaceId,
  item,
  took,
}: {
  workspaceId: string;
  item: AgendaItem;
  took: number | null;
}) {
  const { t, plural } = useT();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted">
      {took !== null ? <TookNote minutes={took} /> : null}
      <ClosedMark item={item} />
      <span className={`rounded-full px-1.5 py-0.5 font-medium ${PURPOSE_PILL[item.purpose]}`}>
        {t(PURPOSE_LABEL[item.purpose])}
      </span>
      {item.minutes !== null ? (
        <span className="tabular-nums">{plural('meetingAgenda.minutes', item.minutes)}</span>
      ) : null}
      {item.presenter ? (
        <span>{t('meetingAgenda.presentedBy', { name: item.presenter.name })}</span>
      ) : null}
      <PaperDueMark paperDue={item.paperDue} />
      {item.document ? (
        <Link href={documentHref(workspaceId, item.document.id)} className={LINK}>
          <FileTextIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="min-w-0 break-words">{item.document.title}</span>
        </Link>
      ) : null}
    </div>
  );
}
