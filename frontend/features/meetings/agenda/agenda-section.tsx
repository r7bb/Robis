'use client';

import { FileTextIcon, PrinterIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useId, useState } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../../lib/links.ts';
import { formatTime } from '../../../lib/time.ts';
import { PURPOSE_LABEL, PURPOSE_PILL } from './agenda-purpose.ts';
import { EditAgenda } from './edit-agenda.tsx';
import { type AgendaItem, useMeetingAgenda } from './use-agenda.ts';

const TOGGLE =
  '-ml-2 mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const LINK =
  'inline-flex min-h-6 min-w-0 items-center gap-1 rounded text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * A meeting's agenda, opened from its card as its papers are: the items
 * in order, each with when it starts, what it is for, its minutes, who
 * brings it and its document. Its organiser or an admin edits it.
 */
export function MeetingAgenda({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={TOGGLE}>
        {t('meetingAgenda.section')}
      </button>
    );
  }
  return (
    <AgendaPanel workspaceId={workspaceId} meetingId={meetingId} onClose={() => setOpen(false)} />
  );
}

function AgendaPanel({
  workspaceId,
  meetingId,
  onClose,
}: {
  workspaceId: string;
  meetingId: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const answer = useMeetingAgenda(workspaceId, meetingId);
  const items = answer.data?.items ?? [];

  return (
    <section
      aria-labelledby={headingId}
      className="mt-3 basis-full space-y-2 rounded-lg border border-line/70 bg-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-xs font-medium text-muted">
          {t('meetingAgenda.section')}
        </h3>
        <div className="flex items-center gap-1">
          {answer.data?.canEdit ? (
            <EditAgenda workspaceId={workspaceId} meetingId={meetingId} items={items} />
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
      {answer.isPending ? (
        <p className="text-xs text-faint">{t('meetingAgenda.loading')}</p>
      ) : answer.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('meetingAgenda.loadFailed')}
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-faint">{t('meetingAgenda.none')}</p>
      ) : (
        <>
          <ol className="space-y-2.5">
            {items.map((item, index) => (
              <AgendaRow key={item.id} workspaceId={workspaceId} number={index + 1} item={item} />
            ))}
          </ol>
          <RunLine total={answer.data.totalMinutes} length={answer.data.meetingMinutes} />
          <Link
            href={`/workspaces/${workspaceId}/meetings/${meetingId}/pack`}
            className={`${LINK} gap-1.5 text-xs`}
          >
            <PrinterIcon aria-hidden="true" className="size-4" />
            {t('meetingAgenda.print')}
          </Link>
        </>
      )}
    </section>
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

/** One item: its start, number and title, then what it is for, its minutes, presenter and document. */
function AgendaRow({
  workspaceId,
  number,
  item,
}: {
  workspaceId: string;
  number: number;
  item: AgendaItem;
}) {
  const { t, plural } = useT();
  return (
    <li className="flex gap-3">
      <span className="w-11 shrink-0 pt-0.5 text-xs tabular-nums text-muted">
        {formatTime(item.startsAt)}
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm text-content">
          <span className="tabular-nums text-faint">{number}.</span> {item.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.6875rem] text-muted">
          <span className={`rounded-full px-1.5 py-0.5 font-medium ${PURPOSE_PILL[item.purpose]}`}>
            {t(PURPOSE_LABEL[item.purpose])}
          </span>
          {item.minutes !== null ? (
            <span className="tabular-nums">{plural('meetingAgenda.minutes', item.minutes)}</span>
          ) : null}
          {item.presenter ? (
            <span>{t('meetingAgenda.presentedBy', { name: item.presenter.name })}</span>
          ) : null}
          {item.document ? (
            <Link href={documentHref(workspaceId, item.document.id)} className={LINK}>
              <FileTextIcon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="min-w-0 break-words">{item.document.title}</span>
            </Link>
          ) : null}
        </div>
        {item.notes ? (
          <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted">{item.notes}</p>
        ) : null}
      </div>
    </li>
  );
}
