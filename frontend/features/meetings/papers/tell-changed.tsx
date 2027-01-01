'use client';

import { ApiError } from '../../../lib/api.ts';
import { useT } from '../../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../../lib/i18n/messages/en.ts';
import { ConfirmButton } from '../../budgets/confirm-button.tsx';
import { type MeetingPaper, useTellPaperChanged } from './use-papers.ts';

/** What a refused telling says, by the reason the server gave. */
const REFUSED: Readonly<Record<string, MessageKey>> = {
  paper_not_changed: 'meetingPapers.tellNotChanged',
  no_recipients: 'meetingPapers.tellNobody',
  meeting_canceled: 'meetingPapers.tellCanceled',
  meeting_started: 'meetingPapers.tellStarted',
};

function refusalKey(error: unknown): MessageKey {
  const code = error instanceof ApiError ? error.code : undefined;
  return (code && REFUSED[code]) || 'meetingPapers.tellFailed';
}

/**
 * For whoever may send the papers, once they are sent: a quiet mark on a
 * paper whose words changed since, and Tell people it changed, asked
 * first in place. What came of it stays after the mark clears.
 */
export function TellChanged({
  workspaceId,
  meetingId,
  paper,
}: {
  workspaceId: string;
  meetingId: string;
  paper: MeetingPaper;
}) {
  const { t, plural } = useT();
  const tell = useTellPaperChanged(workspaceId, meetingId);
  const title = paper.title;
  return (
    <>
      {paper.changedSinceSent ? (
        <>
          <span className="text-[0.6875rem] font-medium text-muted">
            {t('meetingPapers.changedSinceSent')}
          </span>
          <ConfirmButton
            ask={{
              text: t('meetingPapers.tellChanged'),
              label: t('meetingPapers.tellChangedLabel', { title }),
            }}
            question={t('meetingPapers.tellChangedQuestion')}
            yes={{
              text: t('meetingPapers.tellChangedYes'),
              label: t('meetingPapers.tellChangedYesLabel', { title }),
            }}
            keep={{
              text: t('meetingPapers.tellChangedKeep'),
              label: t('meetingPapers.tellChangedKeepLabel', { title }),
            }}
            busy={tell.isPending}
            onConfirm={() => tell.mutate(paper.documentId)}
          />
        </>
      ) : null}
      <p role="status" className="basis-full text-xs text-muted empty:hidden">
        {tell.data ? plural('meetingPapers.toldChanged', tell.data.told) : null}
      </p>
      {tell.isError ? (
        <p role="alert" className="basis-full text-xs text-danger-soft">
          {t(refusalKey(tell.error))}
        </p>
      ) : null}
    </>
  );
}
