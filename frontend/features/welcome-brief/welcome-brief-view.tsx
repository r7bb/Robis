'use client';

import { contracts, type WelcomeBrief } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useMemo } from 'react';
import { call } from '../../lib/api.ts';
import { formatDate, formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { boardHref, documentHref } from '../../lib/links.ts';
import { decisionHref } from '../decisions/decision-model.ts';
import { Part } from '../joining/catch-up-view.tsx';
import { PageFrame } from '../workspace/page-frame.tsx';
import { BriefAttendance } from './brief-attendance.tsx';
import { BriefBudgets } from './brief-budgets.tsx';
import { BriefDues } from './brief-dues.tsx';
import { WhoIsWho, YourSeat } from './brief-seats.tsx';
import { BriefServiceHours } from './brief-service-hours.tsx';
import { BRIEF_LINK, BRIEF_ROW, BRIEF_ROWS, KEY, NONE } from './brief-styles.ts';
import { BriefSummary } from './brief-summary.tsx';
import { briefHrefs, meetingHref } from './welcome-brief-model.ts';

/**
 * A welcome brief (X2), for someone new to the workspace or to a seat:
 * what the record says, as links. Their seat first when they hold one,
 * then the charter, decisions in force, open work by board, meetings to
 * come, key documents, who holds which seat and any dues in use. Every
 * item is one the reader can open; the server leaves out the rest.
 */

const CHIP =
  'shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-[0.6875rem] font-medium text-muted';

type Props = { brief: WelcomeBrief; workspaceId: string };

function Charter({ brief, workspaceId }: Props) {
  const { t } = useT();
  return (
    <Part id="brief-charter" title={t('brief.charter')}>
      {brief.charter ? (
        <p className="text-sm text-muted">
          {t('brief.charterLead')}{' '}
          <Link href={documentHref(workspaceId, brief.charter.documentId)} className={BRIEF_LINK}>
            {brief.charter.title}
          </Link>
        </p>
      ) : (
        <p className={NONE}>{t('brief.charterNone')}</p>
      )}
    </Part>
  );
}

function Decisions({ brief, workspaceId }: Props) {
  const { t, plural } = useT();
  return (
    <Part id="brief-decisions" title={t('brief.decisions')}>
      {brief.decisions.length === 0 ? (
        <p className={NONE}>{t('brief.decisionsNone')}</p>
      ) : (
        <ul className={BRIEF_ROWS}>
          {brief.decisions.map((decision) => (
            <li key={decision.id} className={BRIEF_ROW}>
              <Link
                href={decisionHref(workspaceId, decision.id)}
                className={`${BRIEF_LINK} min-w-0 flex-1`}
              >
                <span className={KEY}>{decision.key}</span>
                <span className="min-w-0 truncate">{decision.title}</span>
              </Link>
              {decision.dissent > 0 ? (
                <span className={CHIP}>{plural('brief.dissent', decision.dissent)}</span>
              ) : null}
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {formatDate(decision.decidedAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Boards({ brief, workspaceId }: Props) {
  const { t } = useT();
  return (
    <Part id="brief-boards" title={t('brief.boards')}>
      {brief.boards.length === 0 ? (
        <p className={NONE}>{t('brief.boardsNone')}</p>
      ) : (
        <ul className={BRIEF_ROWS}>
          {brief.boards.map((board) => (
            <li key={board.id} className={`${BRIEF_ROW} justify-between`}>
              <Link href={boardHref(workspaceId, board.id)} className={`${BRIEF_LINK} min-w-0`}>
                <span className="min-w-0 truncate">{board.name}</span>
              </Link>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {t('brief.boardCounts', { open: board.open, inProgress: board.inProgress })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Meetings({ brief, workspaceId }: Props) {
  const { t } = useT();
  return (
    <Part id="brief-meetings" title={t('brief.meetings')}>
      {brief.meetings.length === 0 ? (
        <p className={NONE}>{t('brief.meetingsNone')}</p>
      ) : (
        <ul className={BRIEF_ROWS}>
          {brief.meetings.map((meeting) => (
            <li key={meeting.id} className={`${BRIEF_ROW} justify-between`}>
              <Link href={meetingHref(workspaceId, meeting.id)} className={`${BRIEF_LINK} min-w-0`}>
                <span className="min-w-0 truncate">{meeting.title}</span>
              </Link>
              <span className="shrink-0 text-xs tabular-nums text-muted">
                {formatDateTime(meeting.nextStartsAt)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Documents({ brief, workspaceId }: Props) {
  const { t, plural } = useT();
  return (
    <Part id="brief-documents" title={t('brief.documents')}>
      {brief.documents.length === 0 ? (
        <p className={NONE}>{t('brief.documentsNone')}</p>
      ) : (
        <ul className={BRIEF_ROWS}>
          {brief.documents.map((document) => (
            <li key={document.id} className={`${BRIEF_ROW} justify-between`}>
              <Link
                href={documentHref(workspaceId, document.id)}
                className={`${BRIEF_LINK} min-w-0`}
              >
                <span className="min-w-0 truncate">{document.title}</span>
              </Link>
              {document.favourites > 0 ? (
                <span className="shrink-0 text-xs text-muted">
                  {plural('brief.kept', document.favourites)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Loaded({ brief, workspaceId }: Props) {
  const hrefs = useMemo(() => briefHrefs(workspaceId, brief), [workspaceId, brief]);
  return (
    <>
      <BriefSummary workspaceId={workspaceId} hrefs={hrefs} />
      <div className="space-y-4">
        {brief.mySeats.map((seat) => (
          <YourSeat key={seat.id} seat={seat} workspaceId={workspaceId} />
        ))}
        <Charter brief={brief} workspaceId={workspaceId} />
        <Decisions brief={brief} workspaceId={workspaceId} />
        <Boards brief={brief} workspaceId={workspaceId} />
        <Meetings brief={brief} workspaceId={workspaceId} />
        <Documents brief={brief} workspaceId={workspaceId} />
        <WhoIsWho brief={brief} workspaceId={workspaceId} />
        <BriefDues brief={brief} workspaceId={workspaceId} />
        <BriefBudgets brief={brief} workspaceId={workspaceId} />
        <BriefAttendance brief={brief} workspaceId={workspaceId} />
        <BriefServiceHours brief={brief} workspaceId={workspaceId} />
      </div>
    </>
  );
}

export function WelcomeBriefView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const brief = useQuery({
    queryKey: ['welcome-brief', workspaceId],
    queryFn: () => call(contracts['joining.welcomeBrief'], { params: { workspaceId } }),
  });
  return (
    <PageFrame title={t('brief.title')} lead={t('brief.lead')}>
      {brief.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('brief.failed')}
        </p>
      ) : !brief.data ? (
        <p className="text-sm text-muted">{t('brief.loading')}</p>
      ) : (
        <Loaded brief={brief.data} workspaceId={workspaceId} />
      )}
    </PageFrame>
  );
}
