'use client';

import { CheckCircleIcon, FileTextIcon, PrinterIcon } from '@phosphor-icons/react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { documentHref } from '../../../lib/links.ts';
import { reveal } from '../../../lib/use-scroll-to-hash.ts';
import { EditPapers } from './edit-papers.tsx';
import { PaperNoteEditor, PaperNoteToggle } from './paper-note.tsx';
import { readLine } from './papers-model.ts';
import { papersAnchor, papersOpensAt } from './papers-to-send-model.ts';
import { SendPapers } from './send-papers.tsx';
import { SharedNotesList, SharedNotesToggle } from './shared-notes.tsx';
import { TellChanged } from './tell-changed.tsx';
import { type MeetingPaper, useMarkPaperRead, useMeetingPapers } from './use-papers.ts';

const TOGGLE =
  '-ml-2 mt-1 inline-flex min-h-6 items-center rounded-md px-2 py-1 text-xs text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const SMALL_BUTTON =
  'inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * A meeting's papers (a board pack), opened from its card as its notes
 * are: the documents to read before it, in order, each a link, with your
 * own mark as read, how many have read it, and your own notes on it that
 * nobody else sees. Its organiser or an admin adds, orders and removes them,
 * and sends them to the people asked once they are ready. A link to
 * `#papers-<meeting id>` (Your day's papers to send) opens them at once and
 * brings them into view.
 */
export function MeetingPapers({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t } = useT();
  // The card mounts once the meetings have loaded, in the browser only.
  const [fromLink] = useState(
    () => typeof window !== 'undefined' && papersOpensAt(window.location.hash, meetingId),
  );
  const [open, setOpen] = useState(fromLink);
  if (!open) {
    return (
      <button
        type="button"
        id={papersAnchor(meetingId)}
        onClick={() => setOpen(true)}
        className={TOGGLE}
      >
        {t('meetingPapers.section')}
      </button>
    );
  }
  return (
    <PapersPanel
      workspaceId={workspaceId}
      meetingId={meetingId}
      fromLink={fromLink}
      onClose={() => setOpen(false)}
    />
  );
}

function PapersPanel({
  workspaceId,
  meetingId,
  fromLink,
  onClose,
}: {
  workspaceId: string;
  meetingId: string;
  /** Opened by a link to it: brought into view once. */
  fromLink: boolean;
  onClose: () => void;
}) {
  const { t } = useT();
  const headingId = useId();
  const box = useRef<HTMLElement>(null);
  const answer = useMeetingPapers(workspaceId, meetingId);
  const mark = useMarkPaperRead(workspaceId, meetingId);
  const papers = answer.data?.papers ?? [];

  useEffect(() => {
    if (fromLink && box.current) reveal(box.current);
  }, [fromLink]);

  return (
    <section
      id={papersAnchor(meetingId)}
      ref={box}
      aria-labelledby={headingId}
      className="mt-3 basis-full scroll-mt-24 space-y-2 rounded-lg border border-line/70 bg-surface p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-xs font-medium text-muted">
          {t('meetingPapers.section')}
        </h3>
        <div className="flex items-center gap-1">
          {answer.data?.canEdit ? (
            <EditPapers workspaceId={workspaceId} meetingId={meetingId} papers={papers} />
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
        <p className="text-xs text-faint">{t('meetingPapers.loading')}</p>
      ) : answer.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('meetingPapers.loadFailed')}
        </p>
      ) : papers.length === 0 ? (
        <p className="text-xs text-faint">{t('meetingPapers.none')}</p>
      ) : (
        <ol className="space-y-1.5">
          {papers.map((paper) => (
            <PaperRow
              key={paper.documentId}
              workspaceId={workspaceId}
              meetingId={meetingId}
              paper={paper}
              attendeeCount={answer.data.attendeeCount}
              tellable={answer.data.canSend && answer.data.papersSentAt !== null}
              busy={mark.isPending && mark.variables?.documentId === paper.documentId}
              onMark={(read) => mark.mutate({ documentId: paper.documentId, read })}
            />
          ))}
        </ol>
      )}
      {answer.data ? (
        <SendPapers workspaceId={workspaceId} meetingId={meetingId} answer={answer.data} />
      ) : null}
      {papers.length > 0 ? (
        <Link
          href={`/workspaces/${workspaceId}/meetings/${meetingId}/pack`}
          className="inline-flex min-h-6 items-center gap-1.5 rounded text-xs text-accent-soft underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          <PrinterIcon aria-hidden="true" className="size-4" />
          {t('meetingPack.open')}
        </Link>
      ) : null}
      {mark.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('meetingPapers.markFailed')}
        </p>
      ) : null}
    </section>
  );
}

/**
 * One paper: its link, how many have read it, your own mark (with a quiet
 * note when its words changed since you marked it, so you can read it and
 * mark it again), your own notes, and notes others shared. For whoever
 * may send the papers, once sent, whether it changed since, to tell them.
 */
function PaperRow({
  workspaceId,
  meetingId,
  paper,
  attendeeCount,
  tellable,
  busy,
  onMark,
}: {
  workspaceId: string;
  meetingId: string;
  paper: MeetingPaper;
  attendeeCount: number;
  /** Whether the viewer may send the papers, and they were sent. */
  tellable: boolean;
  busy: boolean;
  onMark: (read: boolean) => void;
}) {
  const { t } = useT();
  const line = readLine(paper.readCount, attendeeCount);
  const [noting, setNoting] = useState(false);
  const [reading, setReading] = useState(false);
  const notesId = useId();
  const sharedId = useId();
  const changedId = useId();
  const sharedCount = paper.sharedNotes.length;
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <Link
        href={documentHref(workspaceId, paper.documentId)}
        className="inline-flex min-h-6 min-w-0 flex-1 basis-40 items-center gap-1.5 rounded text-sm text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        <FileTextIcon aria-hidden="true" className="size-4 shrink-0 text-faint" />
        <span className="min-w-0 break-words">{paper.title}</span>
      </Link>
      <span className="text-[0.6875rem] tabular-nums text-faint">
        {line.kind === 'share'
          ? t('meetingPapers.readOf', { read: line.read, total: line.total })
          : t('meetingPapers.readBy', { read: line.read })}
      </span>
      {paper.changedSinceRead ? (
        <span id={changedId} className="text-[0.6875rem] font-medium text-muted">
          {t('meetingPapers.changedSinceRead')}
        </span>
      ) : null}
      <button
        type="button"
        aria-pressed={paper.readByMe}
        aria-describedby={paper.changedSinceRead ? changedId : undefined}
        disabled={busy}
        onClick={() => onMark(!paper.readByMe)}
        className={`${SMALL_BUTTON} ${
          paper.readByMe
            ? 'bg-accent/15 font-medium text-accent-soft'
            : 'text-muted hover:bg-content/5 hover:text-content'
        }`}
      >
        <CheckCircleIcon
          aria-hidden="true"
          weight={paper.readByMe ? 'fill' : 'regular'}
          className="size-4"
        />
        {t('meetingPapers.markRead')}
      </button>
      <PaperNoteToggle
        hasNote={paper.myNote !== null}
        shared={paper.myNoteShared}
        open={noting}
        controls={notesId}
        onToggle={() => setNoting((was) => !was)}
      />
      {sharedCount > 0 ? (
        <SharedNotesToggle
          count={sharedCount}
          open={reading}
          controls={sharedId}
          onToggle={() => setReading((was) => !was)}
        />
      ) : null}
      {tellable ? (
        <TellChanged workspaceId={workspaceId} meetingId={meetingId} paper={paper} />
      ) : null}
      {noting ? (
        <PaperNoteEditor
          id={notesId}
          workspaceId={workspaceId}
          meetingId={meetingId}
          paper={paper}
        />
      ) : null}
      {reading && sharedCount > 0 ? (
        <SharedNotesList id={sharedId} notes={paper.sharedNotes} />
      ) : null}
    </li>
  );
}
