'use client';

import { contracts, type NewcomerCatchUp } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { call } from '../../lib/api.ts';
import { formatDate, formatDateTime } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentHref, issueHref } from '../../lib/links.ts';
import { PageFrame } from '../workspace/page-frame.tsx';

/**
 * Catching up as someone new: what the team agreed, decided and said it
 * would try, the open work nobody has, what is coming up, and the notes
 * left by people who handed their work on. Read only; every part is what
 * the reader may read, and says so plainly when there is nothing.
 */

const LINK =
  'rounded font-medium text-content underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';
const NONE = 'text-sm text-muted';

const catchUpKey = (workspaceId: string) => ['newcomer-catch-up', workspaceId] as const;

export function useNewcomerCatchUp(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: catchUpKey(workspaceId),
    queryFn: () => call(contracts['joining.catchUp'], { params: { workspaceId } }),
    enabled,
  });
}

/** One part of a page made of plain cards: the catch-up's, and the welcome brief's. */
export function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section
      aria-labelledby={id}
      className="rounded-xl border border-line/70 bg-raised p-4 shadow-card sm:p-5"
    >
      <h2 id={id} className="text-sm font-semibold text-content">
        {title}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Charter({ data, workspaceId }: { data: NewcomerCatchUp; workspaceId: string }) {
  const { t } = useT();
  return (
    <Part id="catch-up-charter" title={t('joining.charter')}>
      {data.charter ? (
        <p className="text-sm text-muted">
          {t('joining.charterLead')}{' '}
          <Link href={documentHref(workspaceId, data.charter.documentId)} className={LINK}>
            {data.charter.title}
          </Link>
        </p>
      ) : (
        <p className={NONE}>{t('joining.charterNone')}</p>
      )}
    </Part>
  );
}

function Decisions({ data, workspaceId }: { data: NewcomerCatchUp; workspaceId: string }) {
  const { t } = useT();
  return (
    <Part id="catch-up-decisions" title={t('joining.decisions')}>
      {data.decisions.length === 0 ? (
        <p className={NONE}>{t('joining.decisionsNone')}</p>
      ) : (
        <ul className="divide-y divide-line/60 text-sm">
          {data.decisions.map((d) => (
            <li key={d.id} className="flex items-baseline gap-3 py-1.5">
              <Link
                href={`/workspaces/${workspaceId}/decisions/${d.id}`}
                className={`${LINK} shrink-0`}
              >
                {d.key}
              </Link>
              <span className="min-w-0 flex-1 text-content">{d.title}</span>
              <span className="shrink-0 text-muted">{formatDate(d.decidedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function TryNext({ data, workspaceId }: { data: NewcomerCatchUp; workspaceId: string }) {
  const { t } = useT();
  const retro = data.lastRetro;
  return (
    <Part id="catch-up-try" title={t('joining.tryNext')}>
      {!retro ? (
        <p className={NONE}>{t('joining.retroNone')}</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            <Link href={`/workspaces/${workspaceId}/retros/${retro.id}`} className={LINK}>
              {t('joining.retroFrom', { subject: retro.subjectName, board: retro.boardName })}
            </Link>
            {', '}
            {formatDate(retro.createdAt)}
          </p>
          {retro.tryNext.length === 0 ? (
            <p className={`mt-1 ${NONE}`}>{t('joining.tryNextNone')}</p>
          ) : (
            <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-content">
              {retro.tryNext.map((card) => (
                <li key={card.id}>{card.body}</li>
              ))}
            </ul>
          )}
        </>
      )}
    </Part>
  );
}

function Unassigned({ data, workspaceId }: { data: NewcomerCatchUp; workspaceId: string }) {
  const { t } = useT();
  return (
    <Part id="catch-up-waiting" title={t('joining.unassigned')}>
      {data.unassigned.length === 0 ? (
        <p className={NONE}>{t('joining.unassignedNone')}</p>
      ) : (
        <ul className="divide-y divide-line/60 text-sm">
          {data.unassigned.map((issue) => (
            <li key={issue.id} className="flex items-baseline gap-3 py-1.5">
              <Link href={issueHref(workspaceId, issue.id)} className={`${LINK} shrink-0`}>
                {issue.key}
              </Link>
              <span className="min-w-0 flex-1 text-content">{issue.title}</span>
              <span className="shrink-0 text-muted">{issue.boardName}</span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Meetings({ data }: { data: NewcomerCatchUp }) {
  const { t } = useT();
  return (
    <Part id="catch-up-meetings" title={t('joining.meetings')}>
      {data.meetings.length === 0 ? (
        <p className={NONE}>{t('joining.meetingsNone')}</p>
      ) : (
        <ul className="divide-y divide-line/60 text-sm">
          {data.meetings.map((meeting) => (
            <li key={meeting.id} className="flex items-baseline justify-between gap-3 py-1.5">
              <span className="min-w-0 text-content">{meeting.title}</span>
              <span className="shrink-0 text-muted">{formatDateTime(meeting.nextStartsAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

function Handovers({ data }: { data: NewcomerCatchUp }) {
  const { t } = useT();
  return (
    <Part id="catch-up-notes" title={t('joining.handovers')}>
      {data.handovers.length === 0 ? (
        <p className={NONE}>{t('joining.handoversNone')}</p>
      ) : (
        <ul className="space-y-3">
          {data.handovers.map((note) => (
            <li key={note.id} className="text-sm">
              <p className="text-xs text-muted">
                {t('joining.noteFrom', { name: note.authorName, day: formatDate(note.createdAt) })}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap text-pretty text-content">{note.body}</p>
            </li>
          ))}
        </ul>
      )}
    </Part>
  );
}

export function CatchUpView({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const catchUp = useNewcomerCatchUp(workspaceId);
  const data = catchUp.data;
  return (
    <PageFrame title={t('joining.title')} lead={t('joining.lead')}>
      {catchUp.isError ? (
        <p role="alert" className="text-sm text-danger-soft">
          {t('joining.failed')}
        </p>
      ) : !data ? (
        <p className="text-sm text-muted">{t('joining.loading')}</p>
      ) : (
        <div className="space-y-4">
          <Charter data={data} workspaceId={workspaceId} />
          <Decisions data={data} workspaceId={workspaceId} />
          <TryNext data={data} workspaceId={workspaceId} />
          <Unassigned data={data} workspaceId={workspaceId} />
          <Meetings data={data} />
          <Handovers data={data} />
        </div>
      )}
    </PageFrame>
  );
}
