'use client';

import { contracts } from '@robis/shared';
import { useQueries } from '@tanstack/react-query';
import Link from 'next/link';
import { type ReactNode, useId } from 'react';
import { call } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import { usePageTitle } from '../../../lib/page-title.ts';
import { formatDay, formatTime } from '../../../lib/time.ts';
import { WorkspaceMarkdown } from '../../documents/workspace-markdown.tsx';
import { PackInterestHints } from '../../interests/pack-hints.tsx';
import { PackRisks } from '../../risks/pack-risks.tsx';
import { DEFAULT_FILTERS, listQuery } from '../../risks/risk-model.ts';
import { type Risk, useRisks } from '../../risks/use-risks.ts';
import type { ActionsArising } from '../agenda/actions-arising-model.ts';
import { PackActions } from '../agenda/pack-actions.tsx';
import { PackAgenda } from '../agenda/pack-agenda.tsx';
import { useActionsArising, useMeetingAgenda } from '../agenda/use-agenda.ts';
import { ShortNoticeMark } from '../short-notice.tsx';
import { PaperNoteEditor } from './paper-note.tsx';
import { PrintedFor } from './printed-for.tsx';
import { SharedNotesList } from './shared-notes.tsx';
import { type MeetingPaper, useMeetingPapers } from './use-papers.ts';

const BUTTON =
  'inline-flex min-h-9 items-center rounded-md border border-line px-3 text-sm text-content transition-colors hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50';

/**
 * A meeting's pack: the meeting, its summary, its agenda items with their
 * times, the actions from the last meeting, and each of its papers in full, in reading order, one to a printed
 * sheet, to print or save as a PDF.
 * Only the papers the reader may open are in it, as on the meeting. Under
 * each, the reader's own notes on it and the notes others shared on it,
 * kept off the printed sheets. Each printed sheet names who it was printed
 * for and on what day.
 */
export function MeetingPack({
  workspaceId,
  meetingId,
}: {
  workspaceId: string;
  meetingId: string;
}) {
  const { t } = useT();
  const answer = useMeetingPapers(workspaceId, meetingId);
  const agenda = useMeetingAgenda(workspaceId, meetingId);
  const arising = useActionsArising(workspaceId, meetingId);
  // The same query the pack's high risks read, so printing waits for them.
  const risks = useRisks(workspaceId, listQuery(DEFAULT_FILTERS));
  const meeting = answer.data?.meeting;
  const papers = answer.data?.papers ?? [];
  const texts = useQueries({
    queries: papers.map((paper) => ({
      queryKey: ['document', workspaceId, paper.documentId],
      queryFn: () =>
        call(contracts['documents.get'], {
          params: { workspaceId, documentId: paper.documentId },
        }),
    })),
  });
  usePageTitle(
    meeting ? t('meetingPack.title', { meeting: meeting.title }) : t('meetingPapers.section'),
  );
  const ready =
    answer.isSuccess &&
    !agenda.isPending &&
    !arising.isPending &&
    !risks.isPending &&
    texts.every((text) => !text.isPending);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-10 pt-6 sm:px-6 sm:pt-8">
      <PrintedFor />
      <div data-print-hide="" className="mb-6 flex flex-wrap items-center gap-2">
        <Link href={`/workspaces/${workspaceId}/meetings#meeting-${meetingId}`} className={BUTTON}>
          {t('meetingPack.back')}
        </Link>
        <button type="button" className={BUTTON} disabled={!ready} onClick={() => window.print()}>
          {t('meetingPack.print')}
        </button>
      </div>
      {answer.isPending ? (
        <p className="text-sm text-faint">{t('meetingPapers.loading')}</p>
      ) : answer.isError || !meeting ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('meetingPapers.loadFailed')}
        </p>
      ) : (
        <>
          <PackHeader
            meeting={meeting}
            agenda={agenda.data}
            arising={arising.data}
            risks={risks.data?.risks}
            paperIds={papers.map((paper) => paper.documentId)}
            note={<PackInterestHints workspaceId={workspaceId} meetingId={meetingId} />}
          >
            <Contents papers={papers} />
          </PackHeader>
          {papers.map((paper, index) => (
            <PackPaper
              key={paper.documentId}
              workspaceId={workspaceId}
              meetingId={meetingId}
              number={index + 1}
              paper={paper}
              text={texts[index]}
            />
          ))}
        </>
      )}
    </div>
  );
}

type PackMeeting = NonNullable<ReturnType<typeof useMeetingPapers>['data']>['meeting'];
type PackAgendaAnswer = ReturnType<typeof useMeetingAgenda>['data'];

/**
 * The pack's opening: the meeting, when it is, whether it was called off,
 * the reader's own note of what mentions their register of interests,
 * its agenda text, its agenda items, the actions from the last meeting
 * and the high risks,
 * then the contents. With items below
 * it, the text is the meeting's summary.
 */
function PackHeader({
  meeting,
  agenda,
  arising,
  risks,
  paperIds,
  note,
  children,
}: {
  meeting: PackMeeting;
  agenda: PackAgendaAnswer;
  arising: ActionsArising | undefined;
  risks: readonly Risk[] | undefined;
  paperIds: readonly string[];
  /** On screen only, never printed. */
  note: ReactNode;
  children: ReactNode;
}) {
  const { t } = useT();
  const hasItems = (agenda?.items.length ?? 0) > 0;
  return (
    <header>
      <h1 className="text-balance text-xl font-semibold tracking-tight text-content">
        {meeting.title}
      </h1>
      {meeting.committeeName ? (
        <p className="mt-1 break-words text-sm text-content">
          {t('meeting.committee', { name: meeting.committeeName })}
        </p>
      ) : null}
      <p className="mt-1 text-sm tabular-nums text-muted">
        {t('meeting.when', {
          day: formatDay(meeting.startsAt),
          time: formatTime(meeting.startsAt),
          minutes: meeting.durationMinutes,
        })}
      </p>
      <ShortNoticeMark notice={meeting.shortNotice} />
      {meeting.canceled ? (
        <p className="mt-2 text-sm text-danger-soft">{t('meetingPack.canceled')}</p>
      ) : null}
      {note}
      {meeting.agenda ? (
        <section aria-labelledby="pack-agenda" className="mt-5">
          <h2 id="pack-agenda" className="text-sm font-semibold text-content">
            {t(hasItems ? 'meetingAgenda.summary' : 'meetingPack.agenda')}
          </h2>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-content">
            {meeting.agenda}
          </p>
        </section>
      ) : null}
      {agenda ? (
        <PackAgenda
          items={agenda.items}
          totalMinutes={agenda.totalMinutes}
          meetingMinutes={agenda.meetingMinutes}
          paperIds={paperIds}
        />
      ) : null}
      <PackActions arising={arising} />
      <PackRisks risks={risks} />
      {children}
    </header>
  );
}

/** The papers in reading order, numbered as they follow. */
function Contents({ papers }: { papers: readonly MeetingPaper[] }) {
  const { t } = useT();
  return (
    <section aria-labelledby="pack-contents" className="mt-5">
      <h2 id="pack-contents" className="text-sm font-semibold text-content">
        {t('meetingPack.contents')}
      </h2>
      {papers.length === 0 ? (
        <p className="mt-1 text-sm text-faint">{t('meetingPapers.none')}</p>
      ) : (
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-sm text-content">
          {papers.map((paper) => (
            <li key={paper.documentId}>{paper.title}</li>
          ))}
        </ol>
      )}
    </section>
  );
}

type PaperText = {
  isPending: boolean;
  isError: boolean;
  data?: { document: { kind: string; text: string } };
};

/** One paper in full, starting a new printed sheet, with your own notes under it on screen. */
function PackPaper({
  workspaceId,
  meetingId,
  number,
  paper,
  text,
}: {
  workspaceId: string;
  meetingId: string;
  number: number;
  paper: MeetingPaper;
  text: PaperText | undefined;
}) {
  const { t } = useT();
  const document = text?.data?.document;
  return (
    <article
      data-pack-paper={paper.documentId}
      className="mt-10 border-t border-line/70 pt-6 print:mt-0 print:break-before-page print:border-0 print:pt-0"
    >
      <h2 className="text-lg font-semibold text-content">
        {number}. {paper.title}
      </h2>
      <div className="mt-3">
        {!text || text.isPending ? (
          <p className="text-sm text-faint">{t('meetingPapers.loading')}</p>
        ) : text.isError || !document ? (
          <p role="alert" className="text-sm text-danger-soft">
            {t('meetingPack.paperFailed')}
          </p>
        ) : document.kind === 'text' ? (
          // The title is the paper's heading above, so a first line repeating it is left out.
          <WorkspaceMarkdown
            workspaceId={workspaceId}
            text={document.text}
            title={paper.title}
            headingStart={3}
          />
        ) : (
          <p className="text-sm text-muted">{t('meetingPack.whiteboard')}</p>
        )}
      </div>
      <PackPaperNote workspaceId={workspaceId} meetingId={meetingId} paper={paper} />
    </article>
  );
}

/**
 * Your own notes under a paper in the pack, and the notes others shared on
 * it: on screen only, never on the printed sheets.
 */
function PackPaperNote({
  workspaceId,
  meetingId,
  paper,
}: {
  workspaceId: string;
  meetingId: string;
  paper: MeetingPaper;
}) {
  const { t } = useT();
  const headingId = useId();
  return (
    <section
      data-print-hide=""
      aria-labelledby={headingId}
      className="mt-6 rounded-lg border border-line/70 bg-surface p-3"
    >
      <h3 id={headingId} className="text-xs font-medium text-muted">
        {t('paperNotes.heading')}
      </h3>
      <PaperNoteEditor workspaceId={workspaceId} meetingId={meetingId} paper={paper} />
      {paper.sharedNotes.length > 0 ? (
        <div className="mt-4 border-t border-line/70 pt-3">
          <SharedNotesList notes={paper.sharedNotes} headingLevel="h3" />
        </div>
      ) : null}
    </section>
  );
}
